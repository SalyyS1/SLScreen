# SLScreen v2.6.1 (Native Rust + Tauri v2)

**SLScreen** is an ultra-lightweight 60 FPS screen recorder, live on-screen annotator, 120Hz cursor-follow demo studio, and 1-click public link publisher. Built with **Rust + Tauri v2 + static C++20 Windows Graphics Capture**, SLScreen replaces the ~320 MB Electron runtime with a **~3.1 MB Windows installer** and includes a **full browser Web Studio** for Windows, macOS, and Linux. Evolved from [OpenScreen](https://github.com/getopenscreen/openscreen) under the MIT License.

- **Interactive Website & Live Playgrounds**: [https://salyys1.github.io/SLScreen/](https://salyys1.github.io/SLScreen/)
- **Live Browser Web Studio (No Install Required)**: [https://salyys1.github.io/SLScreen/studio/](https://salyys1.github.io/SLScreen/studio/)
- **Windows x64 Releases**: [https://github.com/SalyyS1/SLScreen/releases/latest](https://github.com/SalyyS1/SLScreen/releases/latest)
- **Built-in Languages**: English (default) & Vietnamese (`EN | VI` live switcher across all windows)

---

## Studio Overview

![SLScreen Overview](./docs/media/slscreen-bento-overview.png)

---

## Electron vs SLScreen Native Rust

| Metric | Legacy Electron (~OpenScreen) | SLScreen v2.6.1 (Rust + Tauri v2) |
| :--- | :--- | :--- |
| Windows x64 Installer | ~320 MB | **~3.1 MB** (`SLScreen_2.6.1_x64-setup.exe`) |
| Single-File Portable Binary | Not available | **~10.4 MB** (`SLScreen-portable.exe`, embeds `wgc-capture.exe`) |
| Cold Startup Time | 2.5 - 4.0 seconds | **< 0.5 seconds** |
| 3-30 Min MP4 Export RAM | Entire file buffered in JS heap | **< 16 MB** (`mp4-muxer` `StreamTarget` direct to disk) |
| Older Version Cleanup | Manual uninstall | **Automatic NSIS pre-install uninstaller** (OpenScreen & older SLScreen) |
| Browser Web Mode | Desktop only | **Full Web Studio (`getDisplayMedia` + WebCodecs MP4/GIF)** |
| Telemetry & License | Configurable | **0% Telemetry - MIT License** |

---

## Key Features

1. **OpenScreen-Style Compact Floating HUD Bar (`Ctrl+Shift+M`)**:
   - Frameless, always-on-top mini recording pill hidden from screen recordings via Win32 `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`.
   - Starting a recording automatically hides the main Studio window and switches to the compact HUD pill. Stopping shows real-time MP4 finalization progress (`Stopping Capture -> Sync Audio -> Writing MP4 Index -> Open Studio`) and restores the Studio Editor with your finished take.
2. **Live On-Screen Drawing, Highlighter & Sticky Notes (`Ctrl+Shift+D` / `Ctrl+Shift+X`)**:
   - Press `Ctrl+Shift+D` at any time to draw directly on screen while recording at 60 FPS: **7 tools** (`1` Pen, `2` Highlighter, `3` Arrow, `4` Highlight Box, `5` Auto-Numbered Step Badges `1-2-3`, `6` Pin-on-Screen Sticky Notes, `7` Fading Laser Pointer) in a calm monochromatic Soft Aqua palette.
   - All strokes and notes appear in the recorded video while the pen palette stays on the capture-excluded HUD. Press `Ctrl+Shift+X` (or `Esc`) for **Click-Through mode** so drawings stay pinned while your mouse interacts with underlying apps.
3. **120Hz Optical Cursor-Follow Camera & 9:16 Reels Follow-Cam**:
   - Critically-damped 120Hz viewport spring with 9-tap predictive cursor smoothing and micro-tremor deadzone filtering prevents yo-yo zoom pumping and keeps active UI controls tightly framed in `16:9`, `9:16`, `1:1`, or `4:3`.
   - Includes **Step-Badge Captions**, **Spotlight Dimmer**, **120Hz Cursor Comet Trail**, **Privacy-Safe Shortcut HUD** (records modifier shortcuts like `Ctrl + Shift + D` only, never normal typing or passwords), and **Smart Pace Idle (2.2x)**.
4. **Interactive Studio Editor, 3-Lane Timeline & Disk-Streaming Export**:
   - Click and drag directly on the preview canvas to draw or reposition **Callouts, Arrows, Highlighters, Sticky Notes, and Zoom-Locked Privacy Blurs**.
   - Click any pill on the 3-lane timeline (`Zoom`, `Marks & Captions`, `Speed & Keys`) to adjust zoom strength, toggle Follow Cursor, edit caption/overlay text, change speed multiplier, or press `Delete` to remove it.
   - Pure-Rust loopback `HTTP 206 Partial Content` media server streams long recordings smoothly in WebView2, auto-recovers fragmented MP4s in `%USERPROFILE%\Videos\SLScreen`, preserves recorded audio (`AAC` / `Opus`), and streams exported MP4s straight to disk via `StreamTarget` with a live frame counter and Cancel button.
5. **1-Click Quick Publish & Instant Public Link**:
   - Render and upload MP4 or looping GIF89a straight from Rust TLS to **Catbox CDN** (permanent direct URL <= 200 MB), **Litterbox** (`1h` / `12h` / `24h` / `72h` expiry), **0x0.st**, or a **Custom HTTP Webhook / S3** endpoint, with auto-copied link, Markdown/Chapter snippets, and a local SVG QR code.
6. **Capture-Hidden Smart Teleprompter**:
   - Floating script window with WPM speaking-time estimator, smooth auto-scroll, mirror mode, and `WDA_EXCLUDEFROMCAPTURE` protection.

---

## Global & Editor Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Shift + R` | Start or Stop recording globally (auto-opens Studio Editor on stop) |
| `Ctrl + Shift + M` | Collapse to Compact Floating HUD Bar |
| `Ctrl + Shift + D` | Toggle Live On-Screen Drawing, Highlighter & Sticky Notes |
| `Ctrl + Shift + X` | Toggle Click-Through mode (keep drawings visible while clicking apps) |
| `1` - `7` | Switch annotation tool (Pen, Highlighter, Arrow, Box, Step #, Note, Laser) |
| `Space` / `Delete` | Play/Pause Studio preview / Delete selected Zoom, Overlay, Caption, or Speed pill |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo in Studio Editor and Live Annotation overlay |

---

## Installation (Windows x64 & Web)

Download directly from [GitHub Releases](https://github.com/SalyyS1/SLScreen/releases/latest):

- `SLScreen_2.6.1_x64-setup.exe`: Standard Windows x64 installer (~3.1 MB; automatically closes and uninstalls older OpenScreen or SLScreen versions).
- `SLScreen-portable.exe`: Single-file portable Windows executable (~10.4 MB, no install required).
- `SHA256SUMS.txt`: SHA-256 verification checksums.
- **Browser Web Studio (Windows / macOS / Linux)**: Open [https://salyys1.github.io/SLScreen/studio/](https://salyys1.github.io/SLScreen/studio/) directly in Chrome or Edge.

---

## Build & Verify From Source

```bash
pnpm install
node scripts/generate-nsis-hooks.mjs --check
pnpm run lint
pnpm exec tsc --noEmit
pnpm test
cargo test --manifest-path crates/slscreen-core/Cargo.toml
```

On Windows x64 (compile static C++20 WGC helper and package Tauri NSIS installer):

```bash
node scripts/build-windows-wgc-helper.mjs
cargo test --manifest-path src-tauri/Cargo.toml
pnpm tauri build --bundles nsis
```

---

<details>
<summary>Tom tat nhanh bang Tieng Viet / Vietnamese Quick Summary</summary>

- **SLScreen v2.6.1** là phần mềm quay màn hình 60 FPS, vẽ đánh dấu / dán ghi chú trực tiếp (`Ctrl+Shift+D`), tự zoom bám chuột 120Hz và xuất MP4 kèm âm thanh siêu nhẹ cho Windows (~3.1 MB, viết bằng Rust + Tauri v2, không dùng Electron), với giao diện màu aqua đơn sắc phẳng dịu mắt.
- Hỗ trợ chuyển đổi tức thì **English / Tiếng Việt (`EN | VI`)** ngay trên thanh công cụ ứng dụng và trên trang web [https://salyys1.github.io/SLScreen/](https://salyys1.github.io/SLScreen/).
- Phím tắt nhanh: `Ctrl+Shift+R` Quay/Dừng, `Ctrl+Shift+M` Thanh nổi thu gọn ẩn khỏi video, `Ctrl+Shift+D` Bút vẽ & Ghi chú trực tiếp, `Ctrl+Shift+X` Click xuyên qua.

</details>

---

## License and Attribution

- **SLScreen** is released under the **MIT License** (see [LICENSE](./LICENSE)).
- Copyright notices preserved in full under MIT:
  - `Copyright (c) 2026 SalyyS1`
  - `Copyright (c) 2025 Siddharth Vaddem`
  - `Copyright (c) 2025-2026 OpenScreen contributors`
- Third-party component notices are listed in [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).
