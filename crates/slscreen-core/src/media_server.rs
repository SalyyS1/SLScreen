use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, ErrorKind, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use uuid::Uuid;

pub struct MediaServer {
    port: u16,
    token: String,
    allowed_roots: Arc<Mutex<Vec<PathBuf>>>,
    allowed_files: Arc<Mutex<HashSet<PathBuf>>>,
}

fn canonicalize_path(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

fn path_starts_with(path: &Path, root: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        let p = path.to_string_lossy().replace('\\', "/").to_lowercase();
        let r = root
            .to_string_lossy()
            .replace('\\', "/")
            .trim_end_matches('/')
            .to_lowercase();
        p == r || p.starts_with(&format!("{r}/"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        path.starts_with(root)
    }
}

fn path_equals(a: &Path, b: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        a.to_string_lossy()
            .replace('\\', "/")
            .eq_ignore_ascii_case(&b.to_string_lossy().replace('\\', "/"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        a == b
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = (bytes[i + 1] as char).to_digit(16);
            let lo = (bytes[i + 2] as char).to_digit(16);
            if let (Some(h), Some(l)) = (hi, lo) {
                out.push(((h << 4) | l) as u8);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    for b in input.bytes() {
        let safe = b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~');
        if safe {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn content_type_for(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp4") | Some("m4v") => "video/mp4",
        Some("webm") => "video/webm",
        Some("mkv") => "video/x-matroska",
        Some("mov") => "video/quicktime",
        Some("gif") => "image/gif",
        _ => "application/octet-stream",
    }
}

fn parse_range_header(header: &str, total: u64) -> Option<(u64, u64)> {
    if total == 0 {
        return None;
    }
    let spec = header.trim().strip_prefix("bytes=")?;
    let first = spec.split(',').next()?.trim();
    let (start_s, end_s) = first.split_once('-')?;
    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total.saturating_sub(suffix);
        return Some((start, total - 1));
    }
    let start: u64 = start_s.parse().ok()?;
    if start >= total {
        return None;
    }
    let end = if end_s.is_empty() {
        total - 1
    } else {
        end_s.parse::<u64>().ok()?.min(total - 1)
    };
    if end < start {
        return None;
    }
    Some((start, end))
}

fn cors_headers() -> &'static str {
    "Access-Control-Allow-Origin: *\r\n\
     Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n\
     Access-Control-Allow-Headers: Range, Content-Type\r\n\
     Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n\
     Accept-Ranges: bytes\r\n\
     Cache-Control: no-store\r\n\
     Connection: close\r\n"
}

fn send_status(stream: &mut TcpStream, status: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status}\r\n{}Content-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\n\r\n{body}",
        cors_headers(),
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn is_path_allowed(
    target: &Path,
    roots: &Arc<Mutex<Vec<PathBuf>>>,
    files: &Arc<Mutex<HashSet<PathBuf>>>,
) -> bool {
    if let Ok(guard) = roots.lock() {
        if guard.iter().any(|r| path_starts_with(target, r)) {
            return true;
        }
    }
    if let Ok(guard) = files.lock() {
        if guard.iter().any(|f| path_equals(target, f)) {
            return true;
        }
    }
    false
}

fn handle_connection(
    mut stream: TcpStream,
    expected_token: &str,
    roots: &Arc<Mutex<Vec<PathBuf>>>,
    files: &Arc<Mutex<HashSet<PathBuf>>>,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
        return;
    }

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target_uri = parts.next().unwrap_or("");

    let mut range_header: Option<String> = None;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    break;
                }
                if let Some((k, v)) = trimmed.split_once(':') {
                    if k.eq_ignore_ascii_case("range") {
                        range_header = Some(v.trim().to_string());
                    }
                }
            }
        }
    }

    if method.eq_ignore_ascii_case("OPTIONS") {
        let resp = format!("HTTP/1.1 204 No Content\r\n{}Content-Length: 0\r\n\r\n", cors_headers());
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    if !method.eq_ignore_ascii_case("GET") && !method.eq_ignore_ascii_case("HEAD") {
        send_status(&mut stream, "405 Method Not Allowed", "Method Not Allowed");
        return;
    }

    let (route, query) = target_uri.split_once('?').unwrap_or((target_uri, ""));
    if route != "/media" {
        send_status(&mut stream, "404 Not Found", "Not Found");
        return;
    }

    let mut token_param: Option<String> = None;
    let mut path_param: Option<String> = None;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == "token" {
                token_param = Some(percent_decode(v));
            } else if k == "path" {
                path_param = Some(percent_decode(v));
            }
        }
    }

    if token_param.as_deref() != Some(expected_token) {
        send_status(&mut stream, "403 Forbidden", "Invalid token");
        return;
    }

    let Some(raw_path) = path_param.filter(|p| !p.is_empty()) else {
        send_status(&mut stream, "400 Bad Request", "Missing path");
        return;
    };

    let candidate = PathBuf::from(&raw_path);
    let Ok(canon) = fs::canonicalize(&candidate) else {
        send_status(&mut stream, "404 Not Found", "File not found");
        return;
    };

    if !is_path_allowed(&canon, roots, files) {
        send_status(&mut stream, "403 Forbidden", "Path outside allowed media scope");
        return;
    }

    let Ok(mut file) = File::open(&canon) else {
        send_status(&mut stream, "404 Not Found", "Cannot open file");
        return;
    };
    let Ok(meta) = file.metadata() else {
        send_status(&mut stream, "500 Internal Server Error", "Metadata failed");
        return;
    };
    let total = meta.len();
    let mime = content_type_for(&canon);
    let is_head = method.eq_ignore_ascii_case("HEAD");

    let (status_line, start, length, content_range_hdr) = if let Some(ref rh) = range_header {
        match parse_range_header(rh, total) {
            Some((s, e)) => (
                "HTTP/1.1 206 Partial Content",
                s,
                e - s + 1,
                format!("Content-Range: bytes {s}-{e}/{total}\r\n"),
            ),
            None => {
                let resp = format!(
                    "HTTP/1.1 416 Range Not Satisfiable\r\n{}Content-Range: bytes */{total}\r\nContent-Length: 0\r\n\r\n",
                    cors_headers()
                );
                let _ = stream.write_all(resp.as_bytes());
                let _ = stream.flush();
                return;
            }
        }
    } else {
        ("HTTP/1.1 200 OK", 0, total, String::new())
    };

    let headers = format!(
        "{status_line}\r\n{}Content-Type: {mime}\r\n{content_range_hdr}Content-Length: {length}\r\n\r\n",
        cors_headers()
    );
    if stream.write_all(headers.as_bytes()).is_err() {
        return;
    }
    if is_head || length == 0 {
        let _ = stream.flush();
        return;
    }

    if start > 0 && file.seek(SeekFrom::Start(start)).is_err() {
        return;
    }

    let mut buf = vec![0u8; 64 * 1024];
    let mut remaining = length;
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        match file.read(&mut buf[..to_read]) {
            Ok(0) => break,
            Ok(n) => {
                if let Err(err) = stream.write_all(&buf[..n]) {
                    if matches!(
                        err.kind(),
                        ErrorKind::BrokenPipe | ErrorKind::ConnectionReset | ErrorKind::ConnectionAborted
                    ) {
                        return;
                    }
                    return;
                }
                remaining -= n as u64;
            }
            Err(_) => return,
        }
    }
    let _ = stream.flush();
}

impl MediaServer {
    pub fn start(initial_roots: Vec<PathBuf>) -> Result<Self, String> {
        let listener =
            TcpListener::bind("127.0.0.1:0").map_err(|e| format!("bind media server: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("media server addr: {e}"))?
            .port();
        let token = Uuid::new_v4().simple().to_string();

        let canon_roots: Vec<PathBuf> = initial_roots
            .into_iter()
            .map(|p| canonicalize_path(&p))
            .collect();
        let allowed_roots = Arc::new(Mutex::new(canon_roots));
        let allowed_files = Arc::new(Mutex::new(HashSet::new()));

        let thread_token = token.clone();
        let thread_roots = Arc::clone(&allowed_roots);
        let thread_files = Arc::clone(&allowed_files);

        thread::spawn(move || {
            for conn in listener.incoming() {
                if let Ok(stream) = conn {
                    let tok = thread_token.clone();
                    let roots = Arc::clone(&thread_roots);
                    let files = Arc::clone(&thread_files);
                    thread::spawn(move || {
                        handle_connection(stream, &tok, &roots, &files);
                    });
                }
            }
        });

        Ok(Self {
            port,
            token,
            allowed_roots,
            allowed_files,
        })
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn token(&self) -> &str {
        &self.token
    }

    pub fn allow_root(&self, dir: &Path) {
        let canon = canonicalize_path(dir);
        if let Ok(mut guard) = self.allowed_roots.lock() {
            if !guard.iter().any(|r| path_equals(r, &canon)) {
                guard.push(canon);
            }
        }
    }

    pub fn allow_file(&self, file: &Path) {
        let canon = canonicalize_path(file);
        if let Ok(mut guard) = self.allowed_files.lock() {
            guard.insert(canon);
        }
    }

    pub fn url_for_path(&self, file_path: &str) -> String {
        format!(
            "http://127.0.0.1:{}/media?token={}&path={}",
            self.port,
            self.token,
            percent_encode(file_path)
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    fn raw_http_request(port: u16, req: &str) -> Vec<u8> {
        let mut s = TcpStream::connect(("127.0.0.1", port)).expect("connect");
        s.write_all(req.as_bytes()).expect("write req");
        let mut out = Vec::new();
        s.read_to_end(&mut out).expect("read resp");
        out
    }

    #[test]
    fn serves_full_range_cors_and_enforces_token_and_scope() {
        let dir = env::temp_dir().join(format!("slscreen-media-{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("mkdir");
        let sample = dir.join("clip.mp4");
        let payload = b"0123456789abcdefghijklmnopqrstuvwxyz";
        fs::write(&sample, payload).expect("write clip");

        let outside_dir = env::temp_dir().join(format!("slscreen-outside-{}", Uuid::new_v4()));
        fs::create_dir_all(&outside_dir).expect("mkdir outside");
        let secret = outside_dir.join("secret.mp4");
        fs::write(&secret, b"secret-bytes").expect("write secret");

        let server = MediaServer::start(vec![dir.clone()]).expect("start media server");
        let encoded_sample = percent_encode(&sample.to_string_lossy());
        let encoded_secret = percent_encode(&secret.to_string_lossy());

        // 200 OK full read
        let resp = raw_http_request(
            server.port(),
            &format!(
                "GET /media?token={}&path={encoded_sample} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
                server.token()
            ),
        );
        let text = String::from_utf8_lossy(&resp);
        assert!(text.starts_with("HTTP/1.1 200 OK"));
        assert!(text.contains("Content-Type: video/mp4"));
        assert!(text.contains("Access-Control-Allow-Origin: *"));
        assert!(text.ends_with("0123456789abcdefghijklmnopqrstuvwxyz"));

        // 206 Partial Content byte-range read
        let range_resp = raw_http_request(
            server.port(),
            &format!(
                "GET /media?token={}&path={encoded_sample} HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=10-15\r\n\r\n",
                server.token()
            ),
        );
        let range_text = String::from_utf8_lossy(&range_resp);
        assert!(range_text.starts_with("HTTP/1.1 206 Partial Content"));
        assert!(range_text.contains("Content-Range: bytes 10-15/36"));
        assert!(range_text.ends_with("abcdef"));

        // OPTIONS CORS preflight
        let opt_resp = raw_http_request(
            server.port(),
            "OPTIONS /media HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
        );
        let opt_text = String::from_utf8_lossy(&opt_resp);
        assert!(opt_text.starts_with("HTTP/1.1 204 No Content"));
        assert!(opt_text.contains("Access-Control-Allow-Origin: *"));

        // 403 wrong token
        let bad_tok = raw_http_request(
            server.port(),
            &format!(
                "GET /media?token=wrong&path={encoded_sample} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"
            ),
        );
        assert!(String::from_utf8_lossy(&bad_tok).starts_with("HTTP/1.1 403 Forbidden"));

        // 403 outside allowed scope until explicitly allowed
        let blocked = raw_http_request(
            server.port(),
            &format!(
                "GET /media?token={}&path={encoded_secret} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
                server.token()
            ),
        );
        assert!(String::from_utf8_lossy(&blocked).starts_with("HTTP/1.1 403 Forbidden"));

        server.allow_file(&secret);
        let allowed = raw_http_request(
            server.port(),
            &format!(
                "GET /media?token={}&path={encoded_secret} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
                server.token()
            ),
        );
        assert!(String::from_utf8_lossy(&allowed).starts_with("HTTP/1.1 200 OK"));
        assert!(String::from_utf8_lossy(&allowed).ends_with("secret-bytes"));

        let _ = fs::remove_dir_all(&dir);
        let _ = fs::remove_dir_all(&outside_dir);
    }
}
