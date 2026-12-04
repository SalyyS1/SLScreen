use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureBounds {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WgcCaptureConfig {
    pub schema_version: u32,
    pub display_id: i64,
    pub recording_id: i64,
    pub source_type: String,
    pub source_id: String,
    pub window_handle: String,
    pub output_path: String,
    pub webcam_output_path: String,
    pub webcam_path: String,
    pub fps: u32,
    pub bounds: CaptureBounds,
    pub display_x: i32,
    pub display_y: i32,
    pub display_w: i32,
    pub display_h: i32,
    pub has_display_bounds: bool,
    pub capture_system_audio: bool,
    pub capture_mic: bool,
    pub capture_cursor: bool,
    pub webcam_enabled: bool,
    pub prefer_software_encoder: bool,
    pub hide_desktop_icons: bool,
    pub microphone_device_name: String,
    pub microphone_gain: f64,
    pub webcam_device_name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "event", rename_all = "kebab-case")]
pub enum WgcStdoutEvent {
    Ready,
    RecordingStarted {
        #[serde(default)]
        width: Option<u32>,
        #[serde(default)]
        height: Option<u32>,
    },
    RecordingPaused,
    RecordingResumed,
    RecordingStopped {
        #[serde(rename = "screenPath")]
        screen_path: String,
        #[serde(rename = "webcamPath", default)]
        webcam_path: Option<String>,
    },
    Warning {
        #[serde(default)]
        code: Option<String>,
        #[serde(default)]
        message: Option<String>,
    },
    HardwareEncoderStalled {
        #[serde(default)]
        adapter: Option<String>,
    },
    StopTimeout {
        #[serde(default)]
        step: Option<String>,
    },
}

pub fn parse_wgc_stdout_line(line: &str) -> Option<WgcStdoutEvent> {
    let trimmed = line.trim();
    if !trimmed.starts_with('{') {
        return None;
    }
    serde_json::from_str::<WgcStdoutEvent>(trimmed).ok()
}

pub fn parse_wgc_stderr_stop_step(line: &str) -> Option<(String, Option<String>)> {
    let trimmed = line.trim();
    if !trimmed.starts_with("[stop-timing]") {
        return None;
    }
    let mut step: Option<String> = None;
    let mut phase: Option<String> = None;
    for token in trimmed.split_whitespace() {
        if let Some(v) = token.strip_prefix("step=") {
            if !v.is_empty() {
                step = Some(v.to_string());
            }
        } else if let Some(v) = token.strip_prefix("phase=") {
            if !v.is_empty() {
                phase = Some(v.to_string());
            }
        }
    }
    step.map(|s| (s, phase))
}

pub fn stop_step_progress(step: &str, phase: Option<&str>) -> (u8, &'static str) {
    match step {
        "command-received" => (12, "stopping-capture"),
        "wgc-quiesce" => (24, "stopping-capture"),
        "microphone" | "loopback" | "device-watcher" | "render-keepalive" => (38, "stopping-audio"),
        "webcam" | "audio-mixer" => (52, "stopping-audio"),
        "video-writer-join" => (66, "flushing-video"),
        "encoder-finalize" if phase == Some("begin") => (76, "writing-mp4-index"),
        "encoder-finalize" | "webcam-encoder-finalize" => (90, "writing-mp4-index"),
        "wgc-session-close" => (95, "importing-studio"),
        _ => (45, "flushing-video"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_config_with_expected_camel_case_keys() {
        let cfg = WgcCaptureConfig {
            schema_version: 1,
            display_id: 1,
            recording_id: 42,
            source_type: "display".to_string(),
            source_id: "display:1".to_string(),
            window_handle: String::new(),
            output_path: "C:\\Videos\\SLScreen\\take.mp4".to_string(),
            webcam_output_path: "C:\\Videos\\SLScreen\\take-webcam.mp4".to_string(),
            webcam_path: "C:\\Videos\\SLScreen\\take-webcam.mp4".to_string(),
            fps: 60,
            bounds: CaptureBounds {
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
            },
            display_x: 0,
            display_y: 0,
            display_w: 1920,
            display_h: 1080,
            has_display_bounds: true,
            capture_system_audio: true,
            capture_mic: false,
            capture_cursor: false,
            webcam_enabled: false,
            prefer_software_encoder: false,
            hide_desktop_icons: false,
            microphone_device_name: String::new(),
            microphone_gain: 1.0,
            webcam_device_name: String::new(),
        };
        let json = serde_json::to_string(&cfg).expect("serialize");
        assert!(json.contains("\"schemaVersion\":1"));
        assert!(json.contains("\"captureSystemAudio\":true"));
        assert!(json.contains("\"hasDisplayBounds\":true"));
        assert!(json.contains("\"displayW\":1920"));
        assert!(json.contains("\"displayH\":1080"));
        assert!(json.contains("\"webcamPath\":\"C:\\\\Videos\\\\SLScreen\\\\take-webcam.mp4\""));
    }

    #[test]
    fn parses_wgc_events_and_ignores_plain_logs() {
        assert_eq!(
            parse_wgc_stdout_line(r#"{"event":"ready","schemaVersion":2}"#),
            Some(WgcStdoutEvent::Ready)
        );
        assert_eq!(
            parse_wgc_stdout_line(
                r#"{"event":"recording-stopped","schemaVersion":2,"screenPath":"C:\\out.mp4"}"#
            ),
            Some(WgcStdoutEvent::RecordingStopped {
                screen_path: "C:\\out.mp4".to_string(),
                webcam_path: None,
            })
        );
        assert_eq!(parse_wgc_stdout_line("Recording stopped. Output path: C:\\out.mp4"), None);
    }

    #[test]
    fn parses_stop_timing_stderr_lines_and_progress() {
        assert_eq!(
            parse_wgc_stderr_stop_step("[stop-timing] step=command-received elapsed_ms=0"),
            Some(("command-received".to_string(), None))
        );
        assert_eq!(
            parse_wgc_stderr_stop_step(
                "[stop-timing] step=encoder-finalize elapsed_ms=1420 phase=begin"
            ),
            Some(("encoder-finalize".to_string(), Some("begin".to_string())))
        );
        assert_eq!(stop_step_progress("encoder-finalize", Some("begin")), (76, "writing-mp4-index"));
        assert_eq!(stop_step_progress("encoder-finalize", None), (90, "writing-mp4-index"));
        assert_eq!(stop_step_progress("wgc-session-close", None), (95, "importing-studio"));
        assert_eq!(parse_wgc_stderr_stop_step("INFO: normal log"), None);
    }
}
