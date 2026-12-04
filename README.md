# SLScreen v2.1.0 (Native Rust + Tauri v2)

**SLScreen** là phần mềm quay màn hình 60 FPS, dựng video demo/tutorial/Reels và chia sẻ link công khai tức thì siêu nhẹ cho Windows. Ứng dụng được viết lại hoàn toàn bằng **Rust + Tauri v2 + Windows Graphics Capture (C++20 static)**, loại bỏ hoàn toàn Electron (~320 MB) xuống bộ cài chỉ **~2.5 MB**, kế thừa nền tảng mã nguồn mở [OpenScreen](https://github.com/getopenscreen/openscreen) theo giấy phép MIT.

**SLScreen** is an ultra-lightweight native Rust + Tauri v2 screen recorder, demo video studio, and 1-click public link publisher for Windows (zero Electron runtime, ~2.5 MB installer), evolved from [OpenScreen](https://github.com/getopenscreen/openscreen) under the MIT License.

---

## Live Studio Showcase

![SLScreen v2.1.0 Live Walkthrough](./docs/media/slscreen-showcase.gif)

> Xem video chất lượng Full HD 60 FPS có âm thanh (tải trực tiếp từ GitHub Releases v2.1.0):
> - **Video ngang 16:9 (1080p60 - Facebook Post / YouTube):** [SLScreen-Promo-16x9-1080p60.mp4](https://github.com/SalyyS1/SLScreen/releases/download/v2.1.0/SLScreen-Promo-16x9-1080p60.mp4)
> - **Video dọc 9:16 (1080x1920 60 FPS - Facebook Reels / TikTok / Shorts):** [SLScreen-Reel-9x16-1080x1920-60fps.mp4](https://github.com/SalyyS1/SLScreen/releases/download/v2.1.0/SLScreen-Reel-9x16-1080x1920-60fps.mp4)

![SLScreen v2.1.0 Bento Overview](./docs/media/slscreen-bento-overview.png)

---

## So sánh nhanh: Electron vs SLScreen Native Rust

| Tiêu chí | Bản Electron cũ (~OpenScreen) | SLScreen v2.1 (Rust + Tauri v2) |
| :--- | :--- | :--- |
| Bộ cài Windows x64 | ~320 MB | **~2.5 MB** (`SLScreen_2.1.0_x64-setup.exe`) |
| Bản Portable 1 tệp | Không hỗ trợ | **~8.8 MB** (`SLScreen-portable.exe`, đã nhúng `wgc-capture.exe`) |
| Thời gian khởi động | 2.5 - 4.0 giây | **< 0.5 giây** |
| Runtime & Phụ thuộc | Kèm nguyên Chromium + Node.js | Dùng WebView2 có sẵn trên Windows 10/11 |
| Gỡ bản cũ tự động | Phải gỡ thủ công | **Tự động gỡ OpenScreen & SLScreen cũ** khi cài mới |
| Telemetry / Theo dõi | Có thể cấu hình | **0% Telemetry - MIT License** |

---

## 5 Tính năng nổi bật mới trên v2.1.0 / New in v2.1.0

1. **Public nhanh 1 Click & Lấy link công khai kèm mã QR (`Quick Publish & Link`)**:
   - Kết xuất nhanh MP4 (720p / 1080p60) hoặc GIF lặp và tải thẳng từ lõi Rust TLS lên **Catbox CDN** (link trực tiếp vĩnh viễn <= 200 MB), **Litterbox** (tự hủy sau `1h` / `12h` / `24h` / `72h`), **0x0.st** (tự fallback khi cần) hoặc **Custom Webhook / S3** riêng của bạn.
   - Tự động sao chép link vào clipboard, tạo sẵn nút **Chép Markdown** (cho GitHub PR/Issue), **Chép kèm Chapters** (cho Facebook/YouTube), **Mã QR SVG nội bộ** (quét bằng điện thoại để tải hoặc đăng Facebook Reels ngay) và lưu lịch sử các link đã chia sẻ.
2. **Hiển thị tổ hợp phím tắt an toàn (`Privacy-Safe Keystroke HUD`)**:
   - Tự động bắt các tổ hợp phím tắt (`Ctrl + Shift + B`, `Win + V`, `Alt + Tab`, `F1-F12`) khi quay trên Windows, tuyệt đối không ghi phím gõ chữ thường hay mật khẩu.
   - Cho phép thêm/chỉnh phím tắt trực tiếp trên timeline và chọn vị trí HUD (`Dưới trái`, `Dưới phải`, `Trên giữa`).
3. **Hiệu ứng con trỏ điện ảnh (`Spotlight Focus + 120Hz Comet Trail + Click Ripple`)**:
   - Đèn chiếu **Spotlight Dimmer** tự làm tối phần nền ngoài con trỏ để làm nổi bật khu vực đang thao tác.
   - **Vệt sáng con trỏ 120Hz** mượt mà kết hợp vòng gợn sóng khi click chuột.
4. **Làm mờ thông tin nhạy cảm & Khung chú thích bám sát Zoom (`Zoom-Locked Privacy Blur & Callouts`)**:
   - Che mờ API Key, mật khẩu, email hoặc khung nhấn mạnh UI theo mốc thời gian; vùng làm mờ tự di chuyển và phóng đại chuẩn xác ngay cả khi Auto-Zoom phóng to `1.85x`.
5. **Tự tua nhanh đoạn nghỉ (`Smart Pace Idle 2.2x`) & Mốc thời gian (`Chapters`)**:
   - Lõi Rust tự phân tích chuyển động chuột để phát hiện khoảng trống không thao tác (`>= 2.2s`) ngoài vùng Zoom và chèn tốc độ `2.2x` chỉ bằng 1 cú nhấp.
   - Đánh dấu mốc `Chapters` và sao chép nhanh danh sách timestamp `00:00 ...` cho mô tả Facebook / YouTube.

### Các tính năng cốt lõi đi kèm
- **Quay Windows Graphics Capture (WGC) 60 FPS**: Quay toàn màn hình hoặc cửa sổ ứng dụng kèm âm thanh hệ thống (WASAPI Loopback), microphone và webcam, mã hóa phần cứng H.264 Media Foundation.
- **Tự động Auto-Zoom 120Hz theo Click chuột** và **5 Studio Showcase Presets** (`Crystal Aqua Showcase 16:9`, `Reels / TikTok / Shorts 9:16`, `Minimal White Bento 16:9`, `Deep Midnight Cinema 16:9`, `Raw Fullscreen Tutorial 16:9`), hỗ trợ `Ctrl+Z` / `Ctrl+Y`.
- **Máy nhắc chữ thông minh (`Smart Teleprompter`)**: Sử dụng Win32 `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` ẩn hoàn toàn khỏi khung hình quay, tích hợp đếm số từ và ước tính thời lượng đọc (`@ 130 từ/phút`).
- **Bản quay mẫu tương tác (`Mở bản quay mẫu`)**: Cho phép trải nghiệm ngay toàn bộ phòng dựng Studio chỉ với 1 click trước khi quay thật.
- **Tự động gỡ cài đặt bản cũ (`NSIS_HOOK_PREINSTALL`)**: Khi chạy bộ cài Windows, trình cài đặt tự đóng và gỡ sạch `OpenScreen` cũ (NSIS & Microsoft Store Appx) cùng các bản `SLScreen` trước đó, đồng thời giữ nguyên dữ liệu dự án.

---

## Ảnh chụp thực tế từ ứng dụng / Real App Captures

| Phòng dựng Studio (Deep Ocean Dark) | Public nhanh 1 Click & Mã QR |
| :---: | :---: |
| ![Studio Editor Dark](./docs/media/screen-editor-dark.png) | ![Quick Publish Modal](./docs/media/screen-quick-publish.png) |

| Quay WGC 60 FPS (Crystal Aqua Light) | Máy nhắc chữ ẩn khi quay (Teleprompter) |
| :---: | :---: |
| ![Capture View Light](./docs/media/screen-capture-light.png) | ![Smart Teleprompter](./docs/media/screen-teleprompter.png) |

---

## Cài đặt (Windows x64) / Installation

Tải trực tiếp từ trang [GitHub Releases](https://github.com/SalyyS1/SLScreen/releases/latest):

- `SLScreen_2.1.0_x64-setup.exe`: Bộ cài đặt chuẩn Windows (~2.5 MB, tự động gỡ bản OpenScreen / SLScreen cũ nếu có).
- `SLScreen-portable.exe`: Tệp chạy di động duy nhất (~8.8 MB), không cần cài đặt.
- `SHA256SUMS.txt`: Mã băm SHA-256 kiểm tra toàn vẹn.

---

## Phát triển từ mã nguồn / Development

```bash
pnpm install
node scripts/generate-nsis-hooks.mjs --check
pnpm run lint
pnpm exec tsc --noEmit
pnpm test
cargo test --manifest-path crates/slscreen-core/Cargo.toml
```

Trên Windows x64 (biên dịch helper WGC và đóng gói Tauri):

```bash
node scripts/build-windows-wgc-helper.mjs
cargo test --manifest-path src-tauri/Cargo.toml
pnpm tauri build --bundles nsis
```

---

## Giấy phép và Ghi nhận / License and Attribution

- **SLScreen** được phát hành theo **MIT License** (xem [LICENSE](./LICENSE)).
- Bản quyền được giữ đầy đủ theo điều khoản MIT:
  - `Copyright (c) 2026 SalyyS1`
  - `Copyright (c) 2025 Siddharth Vaddem`
  - `Copyright (c) 2025-2026 OpenScreen contributors`
- Ghi nhận thành phần bên thứ ba nằm trong [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).
