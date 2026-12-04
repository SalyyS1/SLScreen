use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

pub const DEFAULT_SPEAKING_WPM: u32 = 130;

pub const DEMO_SCRIPT_TEMPLATE_HTML: &str = "\
<p><strong>1. Hook (0:00 - 0:08)</strong></p>\
<p>Show the final result right away and explain the core problem in one clear sentence.</p>\
<p><strong>2. Live Walkthrough (0:08 - 0:45)</strong></p>\
<ul><li>Open the main workflow and highlight the key interaction.</li><li>Demonstrate the speed gain or result on screen.</li></ul>\
<p><strong>3. Wrap-up (0:45 - 0:60)</strong></p>\
<p>Summarize the key takeaway and share the download or repository link.</p>";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeleprompterState {
    pub notes_html: String,
    pub speed: u32,
    pub font_size: u32,
    pub mirrored: bool,
}

impl Default for TeleprompterState {
    fn default() -> Self {
        Self {
            notes_html: String::new(),
            speed: 40,
            font_size: 18,
            mirrored: false,
        }
    }
}

pub fn count_words_from_html(html: &str) -> usize {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => {
                in_tag = true;
                out.push(' ');
            }
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    let cleaned = out.replace("&nbsp;", " ");
    cleaned.split_whitespace().count()
}

pub fn estimate_speaking_seconds(words: usize, wpm: u32) -> u64 {
    if words == 0 {
        return 0;
    }
    let safe_wpm = if wpm == 0 { DEFAULT_SPEAKING_WPM } else { wpm } as f64;
    ((words as f64 / safe_wpm) * 60.0).round().max(1.0) as u64
}

pub fn format_speaking_estimate(seconds: u64) -> String {
    if seconds == 0 {
        return "0s".to_string();
    }
    if seconds < 60 {
        return format!("~{seconds}s");
    }
    let mins = seconds / 60;
    let secs = seconds % 60;
    if secs == 0 {
        format!("~{mins}m")
    } else {
        format!("~{mins}m {secs}s")
    }
}

pub fn load_teleprompter_state(path: &Path) -> TeleprompterState {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<TeleprompterState>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_teleprompter_state(path: &Path, state: &TeleprompterState) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create teleprompter dir: {e}"))?;
    }
    let body = serde_json::to_string_pretty(state).map_err(|e| format!("serialize state: {e}"))?;
    fs::write(path, body).map_err(|e| format!("write teleprompter state: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_vietnamese_and_html_words() {
        assert_eq!(count_words_from_html(""), 0);
        assert_eq!(count_words_from_html("<p>Xin chào <b>SLScreen</b> studio</p>"), 4);
        assert!(count_words_from_html(DEMO_SCRIPT_TEMPLATE_HTML) > 25);
    }

    #[test]
    fn formats_speaking_time_compactly() {
        assert_eq!(estimate_speaking_seconds(65, 130), 30);
        assert_eq!(format_speaking_estimate(0), "0s");
        assert_eq!(format_speaking_estimate(45), "~45s");
        assert_eq!(format_speaking_estimate(60), "~1m");
        assert_eq!(format_speaking_estimate(95), "~1m 35s");
    }
}
