use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSource {
    pub id: String,
    pub source_type: String,
    pub name: String,
    pub display_id: i64,
    pub window_handle: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub is_primary: bool,
    pub thumbnail_data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaDeviceInfo {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureInventory {
    pub displays: Vec<CaptureSource>,
    pub windows: Vec<CaptureSource>,
    pub microphones: Vec<MediaDeviceInfo>,
}

#[cfg(target_os = "windows")]
mod imp {
    use super::{CaptureInventory, CaptureSource, MediaDeviceInfo};
    use base64::Engine;
    use image::ImageFormat;
    use std::ffi::OsString;
    use std::io::Cursor;
    use std::mem::{size_of, zeroed};
    use std::os::windows::ffi::OsStringExt;
    use winapi::shared::minwindef::{BOOL, DWORD, LPARAM, TRUE, UINT};
    use winapi::shared::windef::{HDC, HMONITOR, HWND, LPRECT, RECT};
    use winapi::um::dwmapi::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use winapi::um::mmeapi::{waveInGetDevCapsW, waveInGetNumDevs};
    use winapi::um::mmsystem::WAVEINCAPSW;
    use winapi::um::processthreadsapi::GetCurrentProcessId;
    use winapi::um::wingdi::{
        CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits,
        SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        DIB_RGB_COLORS, HALFTONE, SRCCOPY,
    };
    use winapi::um::winuser::{
        EnumDisplayMonitors, EnumWindows, GetDC, GetMonitorInfoW, GetShellWindow,
        GetWindowRect, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
        IsIconic, IsWindowVisible, PrintWindow, ReleaseDC, MONITORINFOEXW, MONITORINFOF_PRIMARY,
    };

    const THUMB_W: i32 = 320;
    const THUMB_H: i32 = 180;
    const PW_RENDERFULLCONTENT: UINT = 0x00000002;

    fn bgra_to_png_data_url(bgra: &[u8], width: u32, height: u32) -> String {
        let mut rgba = Vec::with_capacity(bgra.len());
        for px in bgra.chunks_exact(4) {
            rgba.push(px[2]);
            rgba.push(px[1]);
            rgba.push(px[0]);
            rgba.push(255);
        }
        let Some(img) = image::RgbaImage::from_raw(width, height, rgba) else {
            return String::new();
        };
        let mut buf = Cursor::new(Vec::new());
        if img.write_to(&mut buf, ImageFormat::Png).is_err() {
            return String::new();
        }
        let b64 = base64::engine::general_purpose::STANDARD.encode(buf.into_inner());
        format!("data:image/png;base64,{b64}")
    }

    unsafe fn capture_rect_thumbnail(x: i32, y: i32, w: i32, h: i32) -> String {
        if w <= 0 || h <= 0 {
            return String::new();
        }
        let screen_dc = GetDC(std::ptr::null_mut());
        if screen_dc.is_null() {
            return String::new();
        }
        let mem_dc = CreateCompatibleDC(screen_dc);
        let bmp = CreateCompatibleBitmap(screen_dc, THUMB_W, THUMB_H);
        let old = SelectObject(mem_dc, bmp as *mut _);
        SetStretchBltMode(mem_dc, HALFTONE);
        let ok = StretchBlt(
            mem_dc, 0, 0, THUMB_W, THUMB_H, screen_dc, x, y, w, h, SRCCOPY,
        );
        let mut data_url = String::new();
        if ok != 0 {
            let mut bmi: BITMAPINFO = zeroed();
            bmi.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as DWORD;
            bmi.bmiHeader.biWidth = THUMB_W;
            bmi.bmiHeader.biHeight = -THUMB_H;
            bmi.bmiHeader.biPlanes = 1;
            bmi.bmiHeader.biBitCount = 32;
            bmi.bmiHeader.biCompression = BI_RGB;
            let mut pixels = vec![0u8; (THUMB_W * THUMB_H * 4) as usize];
            if GetDIBits(
                mem_dc,
                bmp,
                0,
                THUMB_H as UINT,
                pixels.as_mut_ptr() as *mut _,
                &mut bmi,
                DIB_RGB_COLORS,
            ) != 0
            {
                data_url = bgra_to_png_data_url(&pixels, THUMB_W as u32, THUMB_H as u32);
            }
        }
        SelectObject(mem_dc, old);
        DeleteObject(bmp as *mut _);
        DeleteDC(mem_dc);
        ReleaseDC(std::ptr::null_mut(), screen_dc);
        data_url
    }

    unsafe fn capture_window_thumbnail(hwnd: HWND, w: i32, h: i32) -> String {
        if w <= 0 || h <= 0 {
            return String::new();
        }
        let screen_dc = GetDC(std::ptr::null_mut());
        if screen_dc.is_null() {
            return String::new();
        }
        let full_dc = CreateCompatibleDC(screen_dc);
        let full_bmp = CreateCompatibleBitmap(screen_dc, w, h);
        let old_full = SelectObject(full_dc, full_bmp as *mut _);

        let printed = PrintWindow(hwnd, full_dc, PW_RENDERFULLCONTENT) != 0
            || PrintWindow(hwnd, full_dc, 0) != 0;

        let mut data_url = String::new();
        if printed {
            let thumb_dc = CreateCompatibleDC(screen_dc);
            let thumb_bmp = CreateCompatibleBitmap(screen_dc, THUMB_W, THUMB_H);
            let old_thumb = SelectObject(thumb_dc, thumb_bmp as *mut _);
            SetStretchBltMode(thumb_dc, HALFTONE);
            StretchBlt(
                thumb_dc, 0, 0, THUMB_W, THUMB_H, full_dc, 0, 0, w, h, SRCCOPY,
            );
            let mut bmi: BITMAPINFO = zeroed();
            bmi.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as DWORD;
            bmi.bmiHeader.biWidth = THUMB_W;
            bmi.bmiHeader.biHeight = -THUMB_H;
            bmi.bmiHeader.biPlanes = 1;
            bmi.bmiHeader.biBitCount = 32;
            bmi.bmiHeader.biCompression = BI_RGB;
            let mut pixels = vec![0u8; (THUMB_W * THUMB_H * 4) as usize];
            if GetDIBits(
                thumb_dc,
                thumb_bmp,
                0,
                THUMB_H as UINT,
                pixels.as_mut_ptr() as *mut _,
                &mut bmi,
                DIB_RGB_COLORS,
            ) != 0
            {
                data_url = bgra_to_png_data_url(&pixels, THUMB_W as u32, THUMB_H as u32);
            }
            SelectObject(thumb_dc, old_thumb);
            DeleteObject(thumb_bmp as *mut _);
            DeleteDC(thumb_dc);
        }

        SelectObject(full_dc, old_full);
        DeleteObject(full_bmp as *mut _);
        DeleteDC(full_dc);
        ReleaseDC(std::ptr::null_mut(), screen_dc);
        data_url
    }

    unsafe extern "system" fn enum_monitor_cb(
        hmon: HMONITOR,
        _hdc: HDC,
        _rect: LPRECT,
        lparam: LPARAM,
    ) -> BOOL {
        let out = &mut *(lparam as *mut Vec<CaptureSource>);
        let mut info: MONITORINFOEXW = zeroed();
        info.cbSize = size_of::<MONITORINFOEXW>() as DWORD;
        if GetMonitorInfoW(hmon, (&mut info as *mut MONITORINFOEXW).cast()) == 0 {
            return TRUE;
        }
        let r = info.rcMonitor;
        let w = r.right - r.left;
        let h = r.bottom - r.top;
        let idx = out.len() + 1;
        let is_primary = (info.dwFlags & MONITORINFOF_PRIMARY) != 0;
        let thumb = capture_rect_thumbnail(r.left, r.top, w, h);
        out.push(CaptureSource {
            id: format!("display:{idx}"),
            source_type: "display".to_string(),
            name: if is_primary {
                format!("Display {idx} - Primary ({w}x{h})")
            } else {
                format!("Display {idx} ({w}x{h})")
            },
            display_id: idx as i64,
            window_handle: String::new(),
            x: r.left,
            y: r.top,
            width: w,
            height: h,
            is_primary,
            thumbnail_data_url: thumb,
        });
        TRUE
    }

    struct WinEnumCtx {
        own_pid: DWORD,
        shell: HWND,
        out: Vec<CaptureSource>,
    }

    unsafe extern "system" fn enum_window_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam as *mut WinEnumCtx);
        if ctx.out.len() >= 18 {
            return TRUE;
        }
        if hwnd == ctx.shell || IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return TRUE;
        }
        let mut pid: DWORD = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == ctx.own_pid {
            return TRUE;
        }
        let mut cloaked: DWORD = 0;
        if DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            (&mut cloaked as *mut DWORD).cast(),
            size_of::<DWORD>() as DWORD,
        ) == 0
            && cloaked != 0
        {
            return TRUE;
        }
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return TRUE;
        }
        let mut buf = vec![0u16; (len + 1) as usize];
        let got = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if got <= 0 {
            return TRUE;
        }
        let title = OsString::from_wide(&buf[..got as usize])
            .to_string_lossy()
            .trim()
            .to_string();
        if title.is_empty() || title == "Program Manager" {
            return TRUE;
        }
        let mut r: RECT = zeroed();
        if GetWindowRect(hwnd, &mut r) == 0 {
            return TRUE;
        }
        let w = r.right - r.left;
        let h = r.bottom - r.top;
        if w < 140 || h < 90 {
            return TRUE;
        }
        let handle_hex = format!("0x{:x}", hwnd as usize);
        let thumb = capture_window_thumbnail(hwnd, w, h);
        ctx.out.push(CaptureSource {
            id: format!("window:{handle_hex}"),
            source_type: "window".to_string(),
            name: title,
            display_id: 0,
            window_handle: handle_hex,
            x: r.left,
            y: r.top,
            width: w,
            height: h,
            is_primary: false,
            thumbnail_data_url: thumb,
        });
        TRUE
    }

    fn list_microphones() -> Vec<MediaDeviceInfo> {
        let mut mics = Vec::new();
        unsafe {
            let count = waveInGetNumDevs();
            for i in 0..count {
                let mut caps: WAVEINCAPSW = zeroed();
                if waveInGetDevCapsW(i as usize, &mut caps, size_of::<WAVEINCAPSW>() as UINT) == 0 {
                    let end = caps
                        .szPname
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(caps.szPname.len());
                    let name = OsString::from_wide(&caps.szPname[..end])
                        .to_string_lossy()
                        .trim()
                        .to_string();
                    if !name.is_empty() {
                        mics.push(MediaDeviceInfo {
                            id: format!("mic:{i}"),
                            name,
                        });
                    }
                }
            }
        }
        mics
    }

    pub fn list_inventory() -> CaptureInventory {
        let mut displays: Vec<CaptureSource> = Vec::new();
        let mut win_ctx = WinEnumCtx {
            own_pid: unsafe { GetCurrentProcessId() },
            shell: unsafe { GetShellWindow() },
            out: Vec::new(),
        };
        unsafe {
            EnumDisplayMonitors(
                std::ptr::null_mut(),
                std::ptr::null(),
                Some(enum_monitor_cb),
                (&mut displays as *mut Vec<CaptureSource>) as LPARAM,
            );
            EnumWindows(
                Some(enum_window_cb),
                (&mut win_ctx as *mut WinEnumCtx) as LPARAM,
            );
        }
        displays.sort_by_key(|d| !d.is_primary);
        CaptureInventory {
            displays,
            windows: win_ctx.out,
            microphones: list_microphones(),
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use super::{CaptureInventory, CaptureSource};

    pub fn list_inventory() -> CaptureInventory {
        CaptureInventory {
            displays: vec![CaptureSource {
                id: "display:1".to_string(),
                source_type: "display".to_string(),
                name: "Primary Display (1920x1080)".to_string(),
                display_id: 1,
                window_handle: String::new(),
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
                is_primary: true,
                thumbnail_data_url: String::new(),
            }],
            windows: Vec::new(),
            microphones: Vec::new(),
        }
    }
}

pub fn list_capture_inventory() -> CaptureInventory {
    imp::list_inventory()
}
