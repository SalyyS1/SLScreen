use crate::sources::list_capture_inventory;
use base64::Engine;
use slscreen_core::wgc_protocol::CaptureBounds;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use uuid::Uuid;

static ANNOTATION_PASSTHROUGH: AtomicBool = AtomicBool::new(false);

pub struct ExportFileRegistry {
    files: Mutex<HashMap<String, (PathBuf, File)>>,
}

impl Default for ExportFileRegistry {
    fn default() -> Self {
        Self {
            files: Mutex::new(HashMap::new()),
        }
    }
}

impl ExportFileRegistry {
    pub fn begin(&self, output_path: &str) -> Result<String, String> {
        let path = PathBuf::from(output_path);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("create export dir: {e}"))?;
        }
        let file = File::create(&path).map_err(|e| format!("create export file: {e}"))?;
        let id = Uuid::new_v4().to_string();
        self.files
            .lock()
            .map_err(|_| "export registry lock poisoned".to_string())?
            .insert(id.clone(), (path, file));
        Ok(id)
    }

    pub fn append_base64(&self, id: &str, chunk_b64: &str) -> Result<usize, String> {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(chunk_b64)
            .map_err(|e| format!("decode export chunk: {e}"))?;
        let mut guard = self
            .files
            .lock()
            .map_err(|_| "export registry lock poisoned".to_string())?;
        let (_, file) = guard
            .get_mut(id)
            .ok_or_else(|| "unknown export handle".to_string())?;
        file.write_all(&bytes)
            .map_err(|e| format!("write export chunk: {e}"))?;
        Ok(bytes.len())
    }

    pub fn write_at_base64(
        &self,
        id: &str,
        position: u64,
        chunk_b64: &str,
    ) -> Result<usize, String> {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(chunk_b64)
            .map_err(|e| format!("decode export chunk: {e}"))?;
        let mut guard = self
            .files
            .lock()
            .map_err(|_| "export registry lock poisoned".to_string())?;
        let (_, file) = guard
            .get_mut(id)
            .ok_or_else(|| "unknown export handle".to_string())?;
        file.seek(SeekFrom::Start(position))
            .map_err(|e| format!("seek export file: {e}"))?;
        file.write_all(&bytes)
            .map_err(|e| format!("write export chunk: {e}"))?;
        Ok(bytes.len())
    }

    pub fn finish(&self, id: &str) -> Result<String, String> {
        let mut guard = self
            .files
            .lock()
            .map_err(|_| "export registry lock poisoned".to_string())?;
        let (path, mut file) = guard
            .remove(id)
            .ok_or_else(|| "unknown export handle".to_string())?;
        file.flush().map_err(|e| format!("flush export file: {e}"))?;
        Ok(path.to_string_lossy().to_string())
    }

    pub fn abort(&self, id: &str) {
        if let Ok(mut guard) = self.files.lock() {
            if let Some((path, _)) = guard.remove(id) {
                let _ = fs::remove_file(path);
            }
        }
    }
}

#[cfg(target_os = "windows")]
pub fn set_window_capture_excluded(window: &WebviewWindow, excluded: bool) -> Result<bool, String> {
    use winapi::shared::windef::HWND;
    use winapi::um::winuser::SetWindowDisplayAffinity;

    const WDA_NONE: u32 = 0x00000000;
    const WDA_MONITOR: u32 = 0x00000001;
    const WDA_EXCLUDEFROMCAPTURE: u32 = 0x00000011;

    let hwnd = window.hwnd().map_err(|e| format!("window hwnd: {e}"))?;
    let raw_hwnd = hwnd.0 as usize as HWND;
    let ok = unsafe {
        if excluded {
            SetWindowDisplayAffinity(raw_hwnd, WDA_EXCLUDEFROMCAPTURE) != 0
                || SetWindowDisplayAffinity(raw_hwnd, WDA_MONITOR) != 0
        } else {
            SetWindowDisplayAffinity(raw_hwnd, WDA_NONE) != 0
        }
    };
    Ok(ok)
}

#[cfg(not(target_os = "windows"))]
pub fn set_window_capture_excluded(_window: &WebviewWindow, _excluded: bool) -> Result<bool, String> {
    Ok(true)
}

pub fn toggle_teleprompter(app: &AppHandle) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("teleprompter") {
        let _ = existing.close();
        return Ok(false);
    }

    let win = WebviewWindowBuilder::new(
        app,
        "teleprompter",
        WebviewUrl::App("index.html#teleprompter".into()),
    )
    .title("SLScreen - Teleprompter")
    .inner_size(460.0, 520.0)
    .min_inner_size(340.0, 320.0)
    .always_on_top(true)
    .resizable(true)
    .decorations(true)
    .build()
    .map_err(|e| format!("open teleprompter window: {e}"))?;

    let _ = set_window_capture_excluded(&win, true);
    let _ = win.set_focus();
    Ok(true)
}

pub fn open_compact_hud(app: &AppHandle, hide_main: bool) -> Result<(), String> {
    if hide_main {
        if let Some(main_win) = app.get_webview_window("main") {
            let _ = main_win.hide();
        }
    }

    if let Some(existing) = app.get_webview_window("hud") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = set_window_capture_excluded(&existing, true);
        let _ = existing.set_focus();
        return Ok(());
    }

    let hud_w = 700.0;
    let hud_h = 136.0;
    let inv = list_capture_inventory();
    let placement = inv
        .displays
        .iter()
        .find(|d| d.is_primary)
        .or_else(|| inv.displays.first())
        .map(|d| {
            let x = d.x as f64 + ((d.width as f64 - hud_w) / 2.0).max(16.0);
            let y = d.y as f64 + (d.height as f64 - hud_h - 48.0).max(32.0);
            (x, y)
        });

    let mut builder = WebviewWindowBuilder::new(app, "hud", WebviewUrl::App("index.html#hud".into()))
        .title("SLScreen HUD")
        .inner_size(hud_w, hud_h)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(false)
        .shadow(false);

    if let Some((x, y)) = placement {
        builder = builder.position(x, y);
    }

    let win = builder
        .build()
        .map_err(|e| format!("open compact hud window: {e}"))?;

    let _ = set_window_capture_excluded(&win, true);
    let _ = win.set_focus();
    Ok(())
}

pub fn restore_main_window(app: &AppHandle, close_hud: bool) -> Result<(), String> {
    if close_hud {
        let _ = close_annotation_overlay(app);
        if let Some(hud) = app.get_webview_window("hud") {
            let _ = hud.close();
        }
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.unminimize();
        let _ = main_win.show();
        let _ = main_win.set_focus();
    }
    Ok(())
}

pub fn toggle_annotation_overlay(
    app: &AppHandle,
    bounds: Option<CaptureBounds>,
) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("annotation") {
        let _ = existing.close();
        ANNOTATION_PASSTHROUGH.store(false, Ordering::Relaxed);
        let _ = app.emit(
            "annotation-visibility",
            serde_json::json!({ "open": false, "passthrough": false }),
        );
        return Ok(false);
    }

    let rect = bounds.unwrap_or_else(|| {
        let inv = list_capture_inventory();
        inv.displays
            .iter()
            .find(|d| d.is_primary)
            .or_else(|| inv.displays.first())
            .map(|d| CaptureBounds {
                x: d.x,
                y: d.y,
                width: d.width,
                height: d.height,
            })
            .unwrap_or(CaptureBounds {
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
            })
    });

    let win = WebviewWindowBuilder::new(
        app,
        "annotation",
        WebviewUrl::App("index.html#annotation".into()),
    )
    .title("SLScreen Annotation Canvas")
    .position(rect.x as f64, rect.y as f64)
    .inner_size(rect.width.max(640) as f64, rect.height.max(480) as f64)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .build()
    .map_err(|e| format!("open annotation overlay: {e}"))?;

    // Keep WDA_NONE on the drawing canvas so live strokes and notes appear in the recorded video.
    let _ = set_window_capture_excluded(&win, false);
    let _ = win.set_ignore_cursor_events(false);
    ANNOTATION_PASSTHROUGH.store(false, Ordering::Relaxed);

    let _ = open_compact_hud(app, false);
    let _ = win.set_focus();
    let _ = app.emit(
        "annotation-visibility",
        serde_json::json!({ "open": true, "passthrough": false }),
    );
    Ok(true)
}

pub fn set_annotation_passthrough(app: &AppHandle, passthrough: bool) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("annotation") {
        win.set_ignore_cursor_events(passthrough)
            .map_err(|e| format!("set annotation passthrough: {e}"))?;
        ANNOTATION_PASSTHROUGH.store(passthrough, Ordering::Relaxed);
        if !passthrough {
            let _ = win.set_focus();
        }
        let _ = app.emit(
            "annotation-visibility",
            serde_json::json!({ "open": true, "passthrough": passthrough }),
        );
        return Ok(passthrough);
    }
    ANNOTATION_PASSTHROUGH.store(false, Ordering::Relaxed);
    Ok(false)
}

pub fn toggle_annotation_passthrough(app: &AppHandle) -> Result<bool, String> {
    let next = !ANNOTATION_PASSTHROUGH.load(Ordering::Relaxed);
    set_annotation_passthrough(app, next)
}

pub fn close_annotation_overlay(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("annotation") {
        let _ = win.close();
    }
    ANNOTATION_PASSTHROUGH.store(false, Ordering::Relaxed);
    let _ = app.emit(
        "annotation-visibility",
        serde_json::json!({ "open": false, "passthrough": false }),
    );
    Ok(())
}

pub fn reveal_in_folder(file_path: &str) -> Result<(), String> {
    let path = Path::new(file_path);
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        if path.exists() {
            Command::new("explorer.exe")
                .arg(format!("/select,{}", path.display()))
                .spawn()
                .map_err(|e| format!("open explorer: {e}"))?;
        } else if let Some(parent) = path.parent() {
            Command::new("explorer.exe")
                .arg(parent)
                .spawn()
                .map_err(|e| format!("open folder: {e}"))?;
        }
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Ok(())
    }
}
