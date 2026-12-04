use base64::Engine;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use uuid::Uuid;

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
