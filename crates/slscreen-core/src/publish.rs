use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use uuid::Uuid;

fn default_provider() -> String {
    "catbox".to_string()
}

fn default_litterbox_expiry() -> String {
    "24h".to_string()
}

fn default_json_key() -> String {
    "url".to_string()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishConfig {
    #[serde(default = "default_provider")]
    pub default_provider: String,
    #[serde(default = "default_litterbox_expiry")]
    pub litterbox_expiry: String,
    #[serde(default)]
    pub custom_endpoint_url: String,
    #[serde(default)]
    pub custom_auth_header: String,
    #[serde(default = "default_json_key")]
    pub custom_response_json_key: String,
}

impl Default for PublishConfig {
    fn default() -> Self {
        Self {
            default_provider: default_provider(),
            litterbox_expiry: default_litterbox_expiry(),
            custom_endpoint_url: String::new(),
            custom_auth_header: String::new(),
            custom_response_json_key: default_json_key(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedShareItem {
    pub id: String,
    pub title: String,
    pub public_url: String,
    pub provider: String,
    pub expires_label: String,
    pub markdown_snippet: String,
    pub size_bytes: u64,
    pub created_at: String,
}

impl PublishedShareItem {
    pub fn new(
        title: String,
        public_url: String,
        provider: String,
        expires_label: String,
        is_gif: bool,
        size_bytes: u64,
    ) -> Self {
        let clean_title = if title.trim().is_empty() {
            "SLScreen Demo".to_string()
        } else {
            title.trim().to_string()
        };
        let markdown_snippet = if is_gif {
            format!("![{clean_title}]({public_url})")
        } else {
            format!("[{clean_title}]({public_url})")
        };
        Self {
            id: Uuid::new_v4().to_string(),
            title: clean_title,
            public_url,
            provider,
            expires_label,
            markdown_snippet,
            size_bytes,
            created_at: Utc::now().to_rfc3339(),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct MultipartPayload {
    pub endpoint_url: String,
    pub content_type: String,
    pub body: Vec<u8>,
}

pub fn normalize_litterbox_expiry(raw: &str) -> &'static str {
    match raw.trim() {
        "1h" => "1h",
        "12h" => "12h",
        "72h" => "72h",
        _ => "24h",
    }
}

fn append_text_field(body: &mut Vec<u8>, boundary: &str, name: &str, value: &str) {
    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(
        format!("Content-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n").as_bytes(),
    );
}

fn sanitize_filename(name: &str) -> String {
    let clean: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(80)
        .collect();
    if clean.is_empty() {
        "slscreen-export.mp4".to_string()
    } else {
        clean
    }
}

pub fn build_multipart_upload(
    provider: &str,
    litterbox_expiry: &str,
    custom_url: &str,
    file_name: &str,
    mime_type: &str,
    file_bytes: &[u8],
) -> Result<MultipartPayload, String> {
    if file_bytes.is_empty() {
        return Err("Cannot publish an empty media file.".to_string());
    }

    let boundary = format!("----SLScreenBoundary{}", Uuid::new_v4().simple());
    let mut body = Vec::with_capacity(file_bytes.len() + 512);
    let safe_name = sanitize_filename(file_name);

    let (endpoint_url, file_field) = match provider.trim() {
        "litterbox" => {
            append_text_field(&mut body, &boundary, "reqtype", "fileupload");
            append_text_field(
                &mut body,
                &boundary,
                "time",
                normalize_litterbox_expiry(litterbox_expiry),
            );
            (
                "https://litterbox.catbox.moe/resources/internals/api.php".to_string(),
                "fileToUpload",
            )
        }
        "0x0" => ("https://0x0.st".to_string(), "file"),
        "custom" => {
            let trimmed = custom_url.trim();
            if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
                return Err(
                    "Custom upload endpoint must start with https:// or http://".to_string(),
                );
            }
            (trimmed.to_string(), "file")
        }
        _ => {
            append_text_field(&mut body, &boundary, "reqtype", "fileupload");
            ("https://catbox.moe/user/api.php".to_string(), "fileToUpload")
        }
    };

    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(
        format!(
            "Content-Disposition: form-data; name=\"{file_field}\"; filename=\"{safe_name}\"\r\nContent-Type: {mime_type}\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(file_bytes);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    Ok(MultipartPayload {
        endpoint_url,
        content_type: format!("multipart/form-data; boundary={boundary}"),
        body,
    })
}

pub fn parse_upload_response(raw: &str, json_key: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Upload server returned an empty response.".to_string());
    }
    if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        let first_line = trimmed.lines().next().unwrap_or(trimmed).trim();
        return Ok(first_line.to_string());
    }
    if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
        let key = if json_key.trim().is_empty() {
            "url"
        } else {
            json_key.trim()
        };
        let candidates = [
            val.get(key).and_then(|v| v.as_str()),
            val.get("url").and_then(|v| v.as_str()),
            val.get("link").and_then(|v| v.as_str()),
            val.get("data")
                .and_then(|d| d.get(key))
                .and_then(|v| v.as_str()),
            val.get("data")
                .and_then(|d| d.get("url"))
                .and_then(|v| v.as_str()),
        ];
        for cand in candidates.into_iter().flatten() {
            let u = cand.trim();
            if u.starts_with("https://") || u.starts_with("http://") {
                return Ok(u.to_string());
            }
        }
    }
    Err(format!(
        "Upload server did not return a valid public URL: {}",
        trimmed.chars().take(120).collect::<String>()
    ))
}

pub fn load_publish_config(path: &Path) -> PublishConfig {
    let Ok(raw) = fs::read_to_string(path) else {
        return PublishConfig::default();
    };
    serde_json::from_str::<PublishConfig>(&raw).unwrap_or_default()
}

pub fn save_publish_config(path: &Path, cfg: &PublishConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create config dir: {e}"))?;
    }
    let body = serde_json::to_string_pretty(cfg).map_err(|e| format!("serialize config: {e}"))?;
    fs::write(path, body).map_err(|e| format!("write publish config: {e}"))
}

pub fn load_share_history(path: &Path) -> Vec<PublishedShareItem> {
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<PublishedShareItem>>(&raw).unwrap_or_default()
}

pub fn record_share_item(
    path: &Path,
    item: PublishedShareItem,
) -> Result<PublishedShareItem, String> {
    let mut history = load_share_history(path);
    history.insert(0, item.clone());
    history.truncate(100);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create share dir: {e}"))?;
    }
    let body =
        serde_json::to_string_pretty(&history).map_err(|e| format!("serialize shares: {e}"))?;
    fs::write(path, body).map_err(|e| format!("write shares: {e}"))?;
    Ok(item)
}

pub fn delete_share_item(path: &Path, id: &str) -> Result<bool, String> {
    let mut history = load_share_history(path);
    let before = history.len();
    history.retain(|item| item.id != id);
    if history.len() == before {
        return Ok(false);
    }
    let body =
        serde_json::to_string_pretty(&history).map_err(|e| format!("serialize shares: {e}"))?;
    fs::write(path, body).map_err(|e| format!("write shares: {e}"))?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn builds_catbox_and_litterbox_multipart_payloads() {
        let catbox = build_multipart_upload(
            "catbox",
            "24h",
            "",
            "demo clip!.mp4",
            "video/mp4",
            b"MP4DATA",
        )
        .expect("catbox payload");
        assert_eq!(catbox.endpoint_url, "https://catbox.moe/user/api.php");
        let text = String::from_utf8_lossy(&catbox.body);
        assert!(text.contains("name=\"reqtype\"\r\n\r\nfileupload"));
        assert!(text.contains("name=\"fileToUpload\"; filename=\"democlip.mp4\""));
        assert!(text.contains("MP4DATA"));

        let litter = build_multipart_upload(
            "litterbox",
            "72h",
            "",
            "preview.gif",
            "image/gif",
            b"GIF89a",
        )
        .expect("litterbox payload");
        assert_eq!(
            litter.endpoint_url,
            "https://litterbox.catbox.moe/resources/internals/api.php"
        );
        let ltext = String::from_utf8_lossy(&litter.body);
        assert!(ltext.contains("name=\"time\"\r\n\r\n72h"));
    }

    #[test]
    fn parses_plain_text_and_json_upload_responses() {
        assert_eq!(
            parse_upload_response("  https://files.catbox.moe/abc123.mp4 \n", "url").unwrap(),
            "https://files.catbox.moe/abc123.mp4"
        );
        assert_eq!(
            parse_upload_response(r#"{"data":{"url":"https://cdn.example.com/v.mp4"}}"#, "url")
                .unwrap(),
            "https://cdn.example.com/v.mp4"
        );
        assert!(parse_upload_response("ERROR: rate limited", "url").is_err());
    }

    #[test]
    fn persists_publish_config_and_share_history() {
        let dir = env::temp_dir().join(format!("slscreen-pub-{}", Uuid::new_v4()));
        let cfg_path = dir.join("publish_config.json");
        let hist_path = dir.join("shares.json");

        let cfg = PublishConfig {
            default_provider: "litterbox".to_string(),
            litterbox_expiry: "12h".to_string(),
            custom_endpoint_url: "https://upload.example.com".to_string(),
            custom_auth_header: String::new(),
            custom_response_json_key: "url".to_string(),
        };
        save_publish_config(&cfg_path, &cfg).expect("save cfg");
        assert_eq!(load_publish_config(&cfg_path), cfg);

        let item = PublishedShareItem::new(
            "Launch Demo".to_string(),
            "https://files.catbox.moe/demo.mp4".to_string(),
            "catbox".to_string(),
            "Permanent".to_string(),
            false,
            1024,
        );
        assert_eq!(
            item.markdown_snippet,
            "[Launch Demo](https://files.catbox.moe/demo.mp4)"
        );
        record_share_item(&hist_path, item.clone()).expect("record share");
        assert_eq!(load_share_history(&hist_path).len(), 1);
        assert!(delete_share_item(&hist_path, &item.id).expect("delete share"));
        assert!(load_share_history(&hist_path).is_empty());

        let _ = fs::remove_dir_all(&dir);
    }
}
