use chrono::Local;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use slscreen_core::cursor_zoom::{generate_auto_zoom_regions, CursorSample, KeystrokeEvent};
use slscreen_core::projects::{upsert_project, StudioProject};
use slscreen_core::wgc_protocol::{
    parse_wgc_stderr_stop_step, parse_wgc_stdout_line, stop_step_progress, CaptureBounds,
    WgcCaptureConfig, WgcStdoutEvent,
};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

static EMBEDDED_WGC_BIN: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/wgc-capture.bin"));

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartRecordingRequest {
    pub source_type: String,
    pub source_id: String,
    pub source_name: String,
    pub display_id: i64,
    pub window_handle: String,
    pub bounds: CaptureBounds,
    pub fps: u32,
    pub capture_system_audio: bool,
    pub capture_mic: bool,
    pub microphone_device_name: String,
    pub capture_cursor: bool,
    #[serde(default = "default_true")]
    pub capture_keystrokes: bool,
    pub webcam_enabled: bool,
    pub webcam_device_name: String,
    pub hide_desktop_icons: bool,
    pub prefer_software_encoder: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStatusEvent {
    pub state: String,
    pub elapsed_ms: u64,
    pub message: Option<String>,
    pub step: Option<String>,
    pub percent: Option<u8>,
}

struct ActiveSession {
    child: Child,
    stdin: Option<ChildStdin>,
    started_at: Instant,
    paused: Arc<AtomicBool>,
    stop_flag: Arc<AtomicBool>,
    cursor_samples: Arc<Mutex<Vec<CursorSample>>>,
    keystrokes: Arc<Mutex<Vec<KeystrokeEvent>>>,
    cursor_thread: Option<JoinHandle<()>>,
    stdout_thread: Option<JoinHandle<Option<(String, Option<String>)>>>,
    stderr_thread: Option<JoinHandle<Vec<String>>>,
    output_path: PathBuf,
    webcam_path: Option<PathBuf>,
    title: String,
    bounds: CaptureBounds,
    width: u32,
    height: u32,
}

#[derive(Default)]
pub struct RecorderManager {
    active: Mutex<Option<ActiveSession>>,
    software_encoder_fallback: Arc<AtomicBool>,
}

pub fn default_recordings_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let dir = PathBuf::from(profile).join("Videos").join("SLScreen");
            let _ = fs::create_dir_all(&dir);
            return dir;
        }
    }
    let dir = std::env::temp_dir().join("SLScreen").join("recordings");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn resolve_wgc_helper_path(app_data_dir: &Path) -> Result<PathBuf, String> {
    if EMBEDDED_WGC_BIN.is_empty() {
        return Err("Native Windows Graphics Capture helper is only bundled on Windows builds.".to_string());
    }
    let mut hasher = Sha256::new();
    hasher.update(EMBEDDED_WGC_BIN);
    let digest = format!("{:x}", hasher.finalize());
    let short_hash = &digest[..12];

    let bin_dir = app_data_dir.join("bin");
    fs::create_dir_all(&bin_dir).map_err(|e| format!("create helper dir: {e}"))?;
    let exe_path = bin_dir.join(format!("wgc-capture-{short_hash}.exe"));
    if !exe_path.is_file() {
        fs::write(&exe_path, EMBEDDED_WGC_BIN).map_err(|e| format!("extract wgc-capture.exe: {e}"))?;
    }
    Ok(exe_path)
}

#[cfg(target_os = "windows")]
fn poll_cursor_sample(bounds: &CaptureBounds, t_ms: u64) -> CursorSample {
    use winapi::shared::windef::POINT;
    use winapi::um::winuser::{GetAsyncKeyState, GetCursorPos, VK_LBUTTON, VK_RBUTTON};

    let mut pt = POINT { x: 0, y: 0 };
    unsafe {
        GetCursorPos(&mut pt);
    }
    let left = unsafe { (GetAsyncKeyState(VK_LBUTTON) as u16 & 0x8000) != 0 };
    let right = unsafe { (GetAsyncKeyState(VK_RBUTTON) as u16 & 0x8000) != 0 };
    let w = bounds.width.max(1) as f64;
    let h = bounds.height.max(1) as f64;
    let norm_x = ((pt.x - bounds.x) as f64 / w).clamp(0.0, 1.0);
    let norm_y = ((pt.y - bounds.y) as f64 / h).clamp(0.0, 1.0);
    CursorSample {
        t_ms,
        x: pt.x,
        y: pt.y,
        norm_x,
        norm_y,
        clicked: left || right,
    }
}

#[cfg(not(target_os = "windows"))]
fn poll_cursor_sample(_bounds: &CaptureBounds, t_ms: u64) -> CursorSample {
    CursorSample {
        t_ms,
        x: 0,
        y: 0,
        norm_x: 0.5,
        norm_y: 0.5,
        clicked: false,
    }
}

#[cfg(target_os = "windows")]
fn poll_shortcut_combo() -> Option<String> {
    use winapi::um::winuser::{
        GetAsyncKeyState, VK_BACK, VK_CONTROL, VK_DELETE, VK_DOWN, VK_ESCAPE, VK_F1, VK_F12,
        VK_LEFT, VK_LWIN, VK_MENU, VK_RETURN, VK_RIGHT, VK_RWIN, VK_SHIFT, VK_SPACE, VK_TAB,
        VK_UP,
    };

    let down = |vk: i32| -> bool { unsafe { (GetAsyncKeyState(vk) as u16 & 0x8000) != 0 } };
    let ctrl = down(VK_CONTROL);
    let alt = down(VK_MENU);
    let shift = down(VK_SHIFT);
    let win = down(VK_LWIN) || down(VK_RWIN);
    let has_mod = ctrl || alt || win;

    let mut key_name: Option<String> = None;

    for vk in VK_F1..=VK_F12 {
        if down(vk) {
            key_name = Some(format!("F{}", (vk - VK_F1) + 1));
            break;
        }
    }

    if key_name.is_none() && has_mod {
        for vk in 0x41i32..=0x5Ai32 {
            if down(vk) {
                key_name = Some(((vk as u8) as char).to_string());
                break;
            }
        }
    }
    if key_name.is_none() && has_mod {
        for vk in 0x30i32..=0x39i32 {
            if down(vk) {
                key_name = Some(((vk as u8) as char).to_string());
                break;
            }
        }
    }
    if key_name.is_none() && has_mod {
        let specials = [
            (VK_TAB, "Tab"),
            (VK_RETURN, "Enter"),
            (VK_SPACE, "Space"),
            (VK_ESCAPE, "Esc"),
            (VK_BACK, "Backspace"),
            (VK_DELETE, "Del"),
            (VK_LEFT, "Left"),
            (VK_RIGHT, "Right"),
            (VK_UP, "Up"),
            (VK_DOWN, "Down"),
        ];
        for (vk, label) in specials {
            if down(vk) {
                key_name = Some(label.to_string());
                break;
            }
        }
    }

    let primary = key_name?;
    let mut parts: Vec<String> = Vec::with_capacity(4);
    if ctrl {
        parts.push("Ctrl".to_string());
    }
    if win {
        parts.push("Win".to_string());
    }
    if alt {
        parts.push("Alt".to_string());
    }
    if shift {
        parts.push("Shift".to_string());
    }
    parts.push(primary);
    Some(parts.join(" + "))
}

#[cfg(not(target_os = "windows"))]
fn poll_shortcut_combo() -> Option<String> {
    None
}

impl RecorderManager {
    pub fn is_recording(&self) -> bool {
        self.active.lock().map(|g| g.is_some()).unwrap_or(false)
    }

    pub fn current_bounds(&self) -> Option<CaptureBounds> {
        self.active
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|s| s.bounds.clone()))
    }

    pub fn start(
        &self,
        app: &AppHandle,
        app_data_dir: &Path,
        req: StartRecordingRequest,
    ) -> Result<(), String> {
        let mut guard = self
            .active
            .lock()
            .map_err(|_| "recorder state lock poisoned".to_string())?;
        if guard.is_some() {
            return Err("A recording session is already active.".to_string());
        }

        let helper = resolve_wgc_helper_path(app_data_dir)?;
        let recordings_dir = default_recordings_dir();
        let stamp = Local::now().format("%Y%m%d-%H%M%S").to_string();
        let output_path = recordings_dir.join(format!("SLScreen-{stamp}.mp4"));
        let webcam_path = if req.webcam_enabled {
            Some(recordings_dir.join(format!("SLScreen-{stamp}-webcam.mp4")))
        } else {
            None
        };

        let webcam_str = webcam_path
            .as_ref()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        let force_software = req.prefer_software_encoder
            || self.software_encoder_fallback.load(Ordering::Relaxed);

        let cfg = WgcCaptureConfig {
            schema_version: 1,
            display_id: req.display_id,
            recording_id: Local::now().timestamp_millis(),
            source_type: req.source_type.clone(),
            source_id: req.source_id.clone(),
            window_handle: req.window_handle.clone(),
            output_path: output_path.to_string_lossy().to_string(),
            webcam_output_path: webcam_str.clone(),
            webcam_path: webcam_str,
            fps: req.fps.clamp(24, 60),
            bounds: req.bounds.clone(),
            display_x: req.bounds.x,
            display_y: req.bounds.y,
            display_w: req.bounds.width,
            display_h: req.bounds.height,
            has_display_bounds: req.source_type == "display",
            capture_system_audio: req.capture_system_audio,
            capture_mic: req.capture_mic,
            capture_cursor: !req.capture_cursor,
            webcam_enabled: req.webcam_enabled,
            prefer_software_encoder: force_software,
            hide_desktop_icons: req.hide_desktop_icons,
            microphone_device_name: req.microphone_device_name.clone(),
            microphone_gain: 1.0,
            webcam_device_name: req.webcam_device_name.clone(),
        };
        let cfg_json =
            serde_json::to_string(&cfg).map_err(|e| format!("serialize capture config: {e}"))?;

        let mut cmd = Command::new(&helper);
        cmd.arg(&cfg_json)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("failed to launch wgc-capture.exe: {e}"))?;
        let stdin = child.stdin.take();
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "missing capture stdout pipe".to_string())?;
        let stderr = child.stderr.take();

        let capture_started = Arc::new(AtomicBool::new(false));
        let started_for_stdout = Arc::clone(&capture_started);
        let sw_fallback_for_stdout = Arc::clone(&self.software_encoder_fallback);
        let app_clone = app.clone();
        let stdout_thread = thread::spawn(move || {
            let reader = BufReader::new(stdout);
            let mut stopped_result: Option<(String, Option<String>)> = None;
            for line in reader.lines().map_while(Result::ok) {
                if let Some(ev) = parse_wgc_stdout_line(&line) {
                    match ev {
                        WgcStdoutEvent::RecordingStarted { .. } => {
                            started_for_stdout.store(true, Ordering::Release);
                            let _ = app_clone.emit(
                                "recording-status",
                                RecordingStatusEvent {
                                    state: "recording".to_string(),
                                    elapsed_ms: 0,
                                    message: None,
                                    step: None,
                                    percent: None,
                                },
                            );
                        }
                        WgcStdoutEvent::RecordingPaused => {
                            let _ = app_clone.emit(
                                "recording-status",
                                RecordingStatusEvent {
                                    state: "paused".to_string(),
                                    elapsed_ms: 0,
                                    message: None,
                                    step: None,
                                    percent: None,
                                },
                            );
                        }
                        WgcStdoutEvent::RecordingResumed => {
                            let _ = app_clone.emit(
                                "recording-status",
                                RecordingStatusEvent {
                                    state: "recording".to_string(),
                                    elapsed_ms: 0,
                                    message: None,
                                    step: None,
                                    percent: None,
                                },
                            );
                        }
                        WgcStdoutEvent::RecordingStopped {
                            screen_path,
                            webcam_path,
                        } => {
                            stopped_result = Some((screen_path, webcam_path));
                        }
                        WgcStdoutEvent::HardwareEncoderStalled { adapter } => {
                            sw_fallback_for_stdout.store(true, Ordering::Relaxed);
                            let adapter_label = adapter.unwrap_or_else(|| "GPU".to_string());
                            let _ = app_clone.emit(
                                "recording-status",
                                RecordingStatusEvent {
                                    state: "warning".to_string(),
                                    elapsed_ms: 0,
                                    message: Some(format!(
                                        "Hardware H.264 encoder stalled on {adapter_label}; future takes will use software H.264."
                                    )),
                                    step: None,
                                    percent: None,
                                },
                            );
                        }
                        WgcStdoutEvent::Warning { message, .. } => {
                            let _ = app_clone.emit(
                                "recording-status",
                                RecordingStatusEvent {
                                    state: "warning".to_string(),
                                    elapsed_ms: 0,
                                    message,
                                    step: None,
                                    percent: None,
                                },
                            );
                        }
                        _ => {}
                    }
                }
            }
            stopped_result
        });

        let app_for_stderr = app.clone();
        let stderr_thread = stderr.map(|pipe| {
            thread::spawn(move || {
                let reader = BufReader::new(pipe);
                let mut tail: Vec<String> = Vec::with_capacity(24);
                for line in reader.lines().map_while(Result::ok) {
                    if let Some((step_name, phase)) = parse_wgc_stderr_stop_step(&line) {
                        let (pct, stage_key) = stop_step_progress(&step_name, phase.as_deref());
                        let _ = app_for_stderr.emit(
                            "recording-status",
                            RecordingStatusEvent {
                                state: "finalizing".to_string(),
                                elapsed_ms: 0,
                                message: None,
                                step: Some(stage_key.to_string()),
                                percent: Some(pct),
                            },
                        );
                    }
                    let trimmed = line.trim();
                    if !trimmed.is_empty()
                        && (trimmed.contains("ERROR:")
                            || trimmed.contains("WARNING:")
                            || trimmed.starts_with("[stop-timing]"))
                    {
                        if tail.len() >= 20 {
                            tail.remove(0);
                        }
                        tail.push(trimmed.to_string());
                    }
                }
                tail
            })
        });

        let paused = Arc::new(AtomicBool::new(false));
        let stop_flag = Arc::new(AtomicBool::new(false));
        let cursor_samples = Arc::new(Mutex::new(Vec::<CursorSample>::with_capacity(4096)));
        let keystrokes = Arc::new(Mutex::new(Vec::<KeystrokeEvent>::new()));

        let started_for_cursor = Arc::clone(&capture_started);
        let bounds_clone = req.bounds.clone();
        let paused_clone = Arc::clone(&paused);
        let stop_clone = Arc::clone(&stop_flag);
        let samples_clone = Arc::clone(&cursor_samples);
        let keystrokes_clone = Arc::clone(&keystrokes);
        let app_for_tick = app.clone();
        let track_cursor = req.capture_cursor;
        let track_keys = req.capture_keystrokes;
        let cursor_thread = thread::spawn(move || {
            let spawn_t0 = Instant::now();
            while !stop_clone.load(Ordering::Relaxed)
                && !started_for_cursor.load(Ordering::Acquire)
                && spawn_t0.elapsed() < Duration::from_millis(1200)
            {
                thread::sleep(Duration::from_millis(8));
            }
            let mut active_dur = Duration::ZERO;
            let mut last_tick = Instant::now();
            let mut last_emit = Instant::now();
            let mut last_combo: Option<(String, u64)> = None;
            while !stop_clone.load(Ordering::Relaxed) {
                let now = Instant::now();
                let dt = now.duration_since(last_tick);
                last_tick = now;
                let is_paused = paused_clone.load(Ordering::Relaxed);
                if !is_paused {
                    active_dur += dt;
                    let active_ms = active_dur.as_millis() as u64;
                    if track_cursor {
                        let sample = poll_cursor_sample(&bounds_clone, active_ms);
                        if let Ok(mut vec) = samples_clone.lock() {
                            vec.push(sample);
                        }
                    }
                    if track_keys {
                        if let Some(combo) = poll_shortcut_combo() {
                            let is_dup = last_combo
                                .as_ref()
                                .map(|(k, t)| k == &combo && active_ms.saturating_sub(*t) < 650)
                                .unwrap_or(false);
                            if !is_dup {
                                last_combo = Some((combo.clone(), active_ms));
                                if let Ok(mut ks) = keystrokes_clone.lock() {
                                    ks.push(KeystrokeEvent {
                                        id: format!("key-{}", uuid::Uuid::new_v4()),
                                        start_ms: active_ms,
                                        end_ms: active_ms.saturating_add(1500),
                                        keys: combo,
                                    });
                                }
                            }
                        }
                    }
                }
                if last_emit.elapsed() >= Duration::from_millis(480) {
                    last_emit = Instant::now();
                    let _ = app_for_tick.emit(
                        "recording-status",
                        RecordingStatusEvent {
                            state: if is_paused {
                                "paused".to_string()
                            } else {
                                "recording".to_string()
                            },
                            elapsed_ms: active_dur.as_millis() as u64,
                            message: None,
                            step: None,
                            percent: None,
                        },
                    );
                }
                thread::sleep(Duration::from_millis(12));
            }
        });

        let title = if req.source_name.trim().is_empty() {
            format!("SLScreen {stamp}")
        } else {
            format!("{} - {stamp}", req.source_name.trim())
        };

        let rec_width = req.bounds.width.max(2) as u32;
        let rec_height = req.bounds.height.max(2) as u32;

        *guard = Some(ActiveSession {
            child,
            stdin,
            started_at: Instant::now(),
            paused,
            stop_flag,
            cursor_samples,
            keystrokes,
            cursor_thread: Some(cursor_thread),
            stdout_thread: Some(stdout_thread),
            stderr_thread,
            output_path,
            webcam_path,
            title,
            bounds: req.bounds,
            width: rec_width,
            height: rec_height,
        });

        let _ = app.emit(
            "recording-status",
            RecordingStatusEvent {
                state: "recording".to_string(),
                elapsed_ms: 0,
                message: None,
                step: None,
                percent: None,
            },
        );
        Ok(())
    }

    pub fn set_paused(&self, pause: bool) -> Result<(), String> {
        let mut guard = self
            .active
            .lock()
            .map_err(|_| "recorder state lock poisoned".to_string())?;
        let session = guard
            .as_mut()
            .ok_or_else(|| "No active recording session.".to_string())?;
        session.paused.store(pause, Ordering::Relaxed);
        if let Some(stdin) = session.stdin.as_mut() {
            let cmd = if pause { "pause\n" } else { "resume\n" };
            let _ = stdin.write_all(cmd.as_bytes());
            let _ = stdin.flush();
        }
        Ok(())
    }

    pub fn stop(&self, app: &AppHandle, projects_index: &Path) -> Result<StudioProject, String> {
        let mut session = {
            let mut guard = self
                .active
                .lock()
                .map_err(|_| "recorder state lock poisoned".to_string())?;
            guard
                .take()
                .ok_or_else(|| "No active recording session.".to_string())?
        };

        let _ = app.emit(
            "recording-status",
            RecordingStatusEvent {
                state: "finalizing".to_string(),
                elapsed_ms: session.started_at.elapsed().as_millis() as u64,
                message: None,
                step: Some("stopping-capture".to_string()),
                percent: Some(8),
            },
        );

        session.stop_flag.store(true, Ordering::Relaxed);
        if let Some(mut stdin) = session.stdin.take() {
            let _ = stdin.write_all(b"stop\n");
            let _ = stdin.flush();
            drop(stdin);
        }

        if let Some(handle) = session.cursor_thread.take() {
            let _ = handle.join();
        }

        let deadline = Instant::now() + Duration::from_secs(90);
        loop {
            match session.child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) if Instant::now() < deadline => {
                    thread::sleep(Duration::from_millis(60));
                }
                _ => {
                    let _ = session.child.kill();
                    let _ = session.child.wait();
                    break;
                }
            }
        }

        let stdout_result = session
            .stdout_thread
            .take()
            .and_then(|h| h.join().ok())
            .flatten();
        let stderr_tail = session
            .stderr_thread
            .take()
            .and_then(|h| h.join().ok())
            .unwrap_or_default();

        let (final_video, final_webcam) = match stdout_result {
            Some((v, w)) => (v, w.filter(|p| Path::new(p).is_file())),
            None => (
                session.output_path.to_string_lossy().to_string(),
                session
                    .webcam_path
                    .filter(|p| p.is_file())
                    .map(|p| p.to_string_lossy().to_string()),
            ),
        };

        let file_bytes = fs::metadata(&final_video).map(|m| m.len()).unwrap_or(0);
        if file_bytes < 4096 {
            let _ = app.emit(
                "recording-status",
                RecordingStatusEvent {
                    state: "stopped".to_string(),
                    elapsed_ms: 0,
                    message: None,
                    step: None,
                    percent: None,
                },
            );
            let detail = stderr_tail
                .iter()
                .rev()
                .find(|l| l.contains("ERROR:"))
                .or_else(|| stderr_tail.last())
                .cloned()
                .unwrap_or_else(|| "output MP4 file was missing or empty".to_string());
            return Err(format!("Recording did not finalize cleanly: {detail}"));
        }

        let samples = session
            .cursor_samples
            .lock()
            .map(|v| v.clone())
            .unwrap_or_default();
        let recorded_keys = session
            .keystrokes
            .lock()
            .map(|v| v.clone())
            .unwrap_or_default();

        let duration_ms = samples
            .last()
            .map(|s| s.t_ms)
            .unwrap_or_else(|| session.started_at.elapsed().as_millis() as u64)
            .max(1000);

        let _ = app.emit(
            "recording-status",
            RecordingStatusEvent {
                state: "finalizing".to_string(),
                elapsed_ms: duration_ms,
                message: None,
                step: Some("importing-studio".to_string()),
                percent: Some(96),
            },
        );

        let cursor_path = Path::new(&final_video).with_extension("cursor.json");
        let saved_cursor = if !samples.is_empty() {
            if let Ok(json) = serde_json::to_string(&samples) {
                if fs::write(&cursor_path, json).is_ok() {
                    Some(cursor_path.to_string_lossy().to_string())
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        };

        let zoom_regions = generate_auto_zoom_regions(&samples, duration_ms);
        let mut project = StudioProject::new(
            session.title,
            final_video,
            final_webcam,
            saved_cursor,
            duration_ms,
            session.width,
            session.height,
            zoom_regions,
            samples,
        );
        project.keystrokes = recorded_keys;
        let saved = upsert_project(projects_index, project)?;

        let _ = app.emit(
            "recording-status",
            RecordingStatusEvent {
                state: "stopped".to_string(),
                elapsed_ms: duration_ms,
                message: None,
                step: Some("importing-studio".to_string()),
                percent: Some(100),
            },
        );
        Ok(saved)
    }
}
