use slscreen_core::publish::{
    build_multipart_upload, normalize_litterbox_expiry, parse_upload_response, record_share_item,
    PublishConfig, PublishedShareItem,
};
use std::fs;
use std::path::Path;
use std::time::Duration;

const MAX_UPLOAD_BYTES: u64 = 200 * 1024 * 1024;

fn post_multipart(
    endpoint_url: &str,
    content_type: &str,
    auth_header: Option<&str>,
    body: &[u8],
) -> Result<String, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(180))
        .timeout_write(Duration::from_secs(180))
        .build();

    let mut req = agent
        .post(endpoint_url)
        .set("User-Agent", "SLScreen/2.1 (+https://github.com/SalyyS1/SLScreen)")
        .set("Content-Type", content_type);

    if let Some(auth) = auth_header {
        let trimmed = auth.trim();
        if !trimmed.is_empty() {
            req = req.set("Authorization", trimmed);
        }
    }

    match req.send_bytes(body) {
        Ok(resp) => resp
            .into_string()
            .map_err(|e| format!("failed reading upload response: {e}")),
        Err(ureq::Error::Status(code, resp)) => {
            let err_body = resp.into_string().unwrap_or_default();
            Err(format!("HTTP {code}: {}", err_body.trim()))
        }
        Err(err) => Err(format!("upload request failed: {err}")),
    }
}

pub fn publish_file_blocking(
    file_path: &Path,
    title: &str,
    provider: &str,
    litterbox_expiry: &str,
    config: &PublishConfig,
    shares_path: &Path,
) -> Result<PublishedShareItem, String> {
    let meta = fs::metadata(file_path).map_err(|e| format!("cannot read media file: {e}"))?;
    let size_bytes = meta.len();
    if size_bytes == 0 {
        return Err("Media file is empty.".to_string());
    }
    if size_bytes > MAX_UPLOAD_BYTES {
        return Err("Media file exceeds the 200 MB quick publish limit.".to_string());
    }

    let bytes = fs::read(file_path).map_err(|e| format!("read media bytes: {e}"))?;
    let file_name = file_path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "slscreen-demo.mp4".to_string());
    let is_gif = file_name.to_ascii_lowercase().ends_with(".gif");
    let mime_type = if is_gif { "image/gif" } else { "video/mp4" };

    let normalized_provider = match provider.trim() {
        "litterbox" => "litterbox",
        "0x0" => "0x0",
        "custom" => "custom",
        _ => "catbox",
    };

    let payload = build_multipart_upload(
        normalized_provider,
        litterbox_expiry,
        &config.custom_endpoint_url,
        &file_name,
        mime_type,
        &bytes,
    )?;

    let auth = if normalized_provider == "custom" {
        Some(config.custom_auth_header.as_str())
    } else {
        None
    };

    let (used_provider, raw_response) = match post_multipart(
        &payload.endpoint_url,
        &payload.content_type,
        auth,
        &payload.body,
    ) {
        Ok(resp) => (normalized_provider, resp),
        Err(primary_err) if normalized_provider == "catbox" => {
            let fallback = build_multipart_upload(
                "0x0",
                litterbox_expiry,
                "",
                &file_name,
                mime_type,
                &bytes,
            )?;
            let resp = post_multipart(
                &fallback.endpoint_url,
                &fallback.content_type,
                None,
                &fallback.body,
            )
            .map_err(|fb_err| format!("catbox failed ({primary_err}); fallback failed ({fb_err})"))?;
            ("0x0", resp)
        }
        Err(err) => return Err(err),
    };

    let public_url = parse_upload_response(&raw_response, &config.custom_response_json_key)?;
    let expires_label = match used_provider {
        "litterbox" => normalize_litterbox_expiry(litterbox_expiry).to_string(),
        "0x0" => "30d+".to_string(),
        "custom" => "Custom".to_string(),
        _ => "Permanent".to_string(),
    };

    let item = PublishedShareItem::new(
        title.to_string(),
        public_url,
        used_provider.to_string(),
        expires_label,
        is_gif,
        size_bytes,
    );
    record_share_item(shares_path, item)
}
