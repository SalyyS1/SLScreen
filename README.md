# SLScreen v2.2.0 (Native Rust + Tauri v2)

**SLScreen** là phần mềm quay màn hình 60 FPS, dựng video demo/tutorial/Reels và chia sẻ link công khai tức thì siêu nhẹ cho Windows. Ứng dụng được viết lại hoàn toàn bằng **Rust + Tauri v2 + Windows Graphics Capture (C++20 static)**, loại bỏ hoàn toàn Electron (~320 MB) xuống bộ cài chỉ **~3.0 MB**, kế thừa nền tảng mã nguồn mở [OpenScreen](https://github.com/getopenscreen/openscreen) theo giấy phép MIT.

**SLScreen** is an ultra-lightweight native Rust + Tauri v2 screen recorder, demo video studio, and 1-click public link publisher for Windows (zero Electron runtime, ~3.0 MB installer), evolved from [OpenScreen](https://github.com/getopenscreen/openscreen) under the MIT License.

---

## 1. Feature Showcase - Phòng Dựng & Public Link 1 Click

![SLScreen v2.2.0 Live Feature Showcase](./docs/media/slscreen-hero-showcase.webp)

![SLScreen v2.2.0 White Bento Overview](./docs/media/slscreen-bento-overview.png)

### Cận cảnh tính năng / Feature Close-Ups

| Phòng dựng 120Hz (Auto-Zoom, Vector Cursor, Spotlight & Smart Pace) | Public Video Nhanh 1 Click & Mã QR (Catbox / Litterbox / 0x0.st) |
| :---: | :---: |
| ![Cinema FX Close-Up](./docs/media/feature-cinema-fx.webp) | ![Quick Publish Close-Up](./docs/media/feature-quick-publish.webp) |

---

## 2. Product Showcase Case Study - Quay & Dựng Thực Tế Cho [SLClean](https://github.com/SalyyS1/SLClean)

Toàn bộ video giới thiệu bên dưới của phần mềm dọn rác Windows & tra cứu phiên AI **[SLClean v0.71](https://github.com/SalyyS1/SLClean)** được quay trực tiếp ở 60 FPS và kết xuất hoàn toàn bằng bộ máy **Cinema Spring & Deadzone Camera Engine** của **SLScreen v2.2.0** (zoom quang học lò xo giảm chấn tới hạn không giật ngược, tự nối vùng chống yo-yo, khóa khung deadzone chống rung nền, nam châm căn mép chống cắt chữ và chế độ **Portrait Follow-Cam 9:16** cân bằng cho Reels):

![SLClean v0.71 Product Showcase Made with SLScreen](./docs/media/slclean-product-showcase.webp)

![SLClean v0.71 Bento Overview](./docs/media/slclean-bento-card.png)

### Tải Video Full HD 60 FPS (Kèm Âm Thanh Stereo - Chuẩn Facebook / Reels / TikTok)

| Video Showcase | Tỉ lệ & Thông số | Tải trực tiếp (GitHub Releases v2.2.0) |
| :--- | :--- | :--- |
| **SLScreen Feature Promo** | 16:9 - 1920x1080 @ 60 FPS (H.264 + AAC) | [SLScreen-Feature-Promo-16x9-1080p60.mp4](https://github.com/SalyyS1/SLScreen/releases/download/v2.2.0/SLScreen-Feature-Promo-16x9-1080p60.mp4) |
| **SLScreen Feature Reel** | 9:16 - 1080x1920 @ 60 FPS (Portrait Follow-Cam) | [SLScreen-Feature-Reel-9x16-1080x1920-60fps.mp4](https://github.com/SalyyS1/SLScreen/releases/download/v2.2.0/SLScreen-Feature-Reel-9x16-1080x1920-60fps.mp4) |
| **SLClean Product Showcase** | 16:9 - 1920x1080 @ 60 FPS (Dựng bằng SLScreen v2.2.0) | [SLClean-Product-Showcase-16x9-1080p60.mp4](https://github.com/SalyyS1/SLScreen/releases/download/v2.2.0/SLClean-Product-Showcase-16x9-1080p60.mp4) |
| **SLClean Product Reel** | 9:16 - 1080x1920 @ 60 FPS (Portrait Follow-Cam) | [SLClean-Product-Reel-9x16-1080x1920-60fps.mp4](https://github.com/SalyyS1/SLScreen/releases/download/v2.2.0/SLClean-Product-Reel-9x16-1080x1920-60fps.mp4) |

---

## So sánh nhanh: Electron vs SLScreen Native Rust

| Tiêu chí | Bản Electron cũ (~OpenScreen) | SLScreen v2.2.0 (Rust + Tauri v2) |
| :--- | :--- | :--- |
| Bộ cài Windows x64 | ~320 MB | **~3.0 MB** (`SLScreen_2.2.0_x64-setup.exe`) |
| Bản Portable 1 tệp | Không hỗ trợ | **~10.1 MB** (`SLScreen-portable.exe`, đã nhúng `wgc-capture.exe`) |
| Thời gian khởi động | 2.5 - 4.0 giây | **< 0.5 giây** |
| Runtime & Phụ thuộc | Kèm nguyên Chromium + Node.js | Dùng WebView2 có sẵn trên Windows 10/11 |
| Gỡ bản cũ tự động | Phải gỡ thủ công | **Tự động gỡ OpenScreen & SLScreen cũ** khi cài mới |
| Telemetry / Theo dõi | Có thể cấu hình | **0% Telemetry - MIT License** |

---

## 5 Tính năng nổi bật trên v2.2.0 / Key Features

1. **Cinema Spring & Deadzone Camera Engine (`v2.2.0`)**:
   - **Zoom quang học lò xo giảm chấn tới hạn (Critically-Damped Spring, 120Hz)**: tích phân trực tiếp 4 biên khung nguồn `(left, top, width, height)` giúp máy quay phóng thẳng theo tia quang học, triệt tiêu hoàn toàn hiện tượng lượn cong parabol, bật ngược hay đập biên khung hình. Cho phép chọn nhanh 3 chế độ **Êm dịu / Cân bằng / Nhanh gọn** ngay trong phòng dựng.
   - **Chống giật yo-yo (Anti-Yo-Yo Bridging)**: tự động nối các cú click hoặc vùng zoom gần nhau thành một nhịp lia máy liền mạch thay vì tụt về `1.0x` rồi giật phóng lại. Các cú click ở xa nhau sẽ nối tiếp thành hai vùng liền kề thay vì lấy trung điểm rơi vào khoảng trống.
   - **Khóa khung chân máy & Nam châm chống cắt chữ (Comfort Deadzone + Edge/Sidebar Magnets)**: khi con trỏ di chuyển nhẹ trong vùng an toàn (`48%-60%`), khung hình đứng yên hoàn toàn cho mắt dễ đọc; khi zoom vào vùng làm việc chính, camera tự căn mép vào ranh giới sidebar để không bao giờ cắt chữ đầu tiêu đề.
   - **Portrait Follow-Cam 9:16 cân bằng (`1:0.86`)**: mở rộng tầm nhìn ngang của thẻ video trên khung dọc Reels/TikTok/Shorts kết hợp con trỏ vector sắc nét ở mọi mức phóng đại.
2. **Public nhanh 1 Click & Lấy link công khai kèm mã QR (`Quick Publish & Link`)**:
   - Kết xuất nhanh MP4 (720p / 1080p60) hoặc GIF lặp và tải thẳng từ lõi Rust TLS lên **Catbox CDN** (link trực tiếp vĩnh viễn <= 200 MB), **Litterbox** (tự hủy sau `1h` / `12h` / `24h` / `72h`), **0x0.st** (tự fallback khi cần) hoặc **Custom Webhook / S3** riêng của bạn.
   - Tự động sao chép link vào clipboard, tạo sẵn nút **Chép Markdown** (cho GitHub PR/Issue), **Chép kèm Chapters** (cho Facebook/YouTube), **Mã QR SVG nội bộ** (quét bằng điện thoại để tải hoặc đăng Facebook Reels ngay) và lưu lịch sử các link đã chia sẻ.
3. **Hiển thị tổ hợp phím tắt an toàn (`Privacy-Safe Keystroke HUD`)**:
   - Tự động bắt các tổ hợp phím tắt (`Ctrl + K`, `Ctrl + Shift + B`, `Win + V`, `F1-F12`) khi quay trên Windows, tuyệt đối không ghi phím gõ chữ thường hay mật khẩu.
4. **Đèn chiếu Spotlight, Vệt sáng con trỏ 120Hz & Làm mờ bám sát Zoom (`Cinema FX & Privacy Blur`)**:
   - Đèn chiếu **Spotlight Dimmer** làm dịu phần nền ngoài con trỏ, vệt sáng con trỏ 120Hz kết hợp vòng gợn sóng khi click.
   - Che mờ API Key / mật khẩu hoặc tạo khung chú thích bám chuẩn tọa độ ngay cả khi Auto-Zoom phóng to.
5. **Tự tua nhanh đoạn nghỉ (`Smart Pace Idle 2.2x`), Mốc thời gian (`Chapters`) & Máy nhắc chữ ẩn khi quay (`Teleprompter`)**:
   - Lõi Rust tự phát hiện khoảng trống không thao tác (`>= 2.2s`) ngoài vùng Zoom để tua nhanh `2.2x` chỉ bằng 1 click.
   - Cửa sổ Smart Teleprompter dùng Win32 `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` ẩn hoàn toàn khỏi khung hình quay.
   - Bộ cài Windows tích hợp `NSIS_HOOK_PREINSTALL` tự động đóng và gỡ sạch bản `OpenScreen` (NSIS + MS Store Appx) và bản `SLScreen` cũ hơn trước khi cài bản mới.

---

## Cài đặt (Windows x64) / Installation

Tải trực tiếp từ trang [GitHub Releases](https://github.com/SalyyS1/SLScreen/releases/latest):

- `SLScreen_2.2.0_x64-setup.exe`: Bộ cài đặt chuẩn Windows (~3.0 MB, tự động gỡ bản OpenScreen / SLScreen cũ nếu có).
- `SLScreen-portable.exe`: Tệp chạy di động duy nhất (~10.1 MB), không cần cài đặt.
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
