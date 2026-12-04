# SLScreen v2.0.0 (Native Rust + Tauri v2)

**SLScreen** là phần mềm quay màn hình và phòng dựng video demo, tutorial, Reels/Shorts siêu nhẹ cho Windows, được viết lại hoàn toàn bằng **Rust + Tauri v2 + Windows Graphics Capture** (loại bỏ hoàn toàn Electron nặng nề), phát triển tiếp từ nền tảng mã nguồn mở [OpenScreen](https://github.com/getopenscreen/openscreen) theo giấy phép MIT.

**SLScreen** is an ultra-lightweight native Rust + Tauri v2 Crystal Aqua screen recorder and demo video studio for Windows (zero Electron runtime), evolved from [OpenScreen](https://github.com/getopenscreen/openscreen) under the MIT License.

---

## Tại sao chuyển từ Electron sang Rust + Tauri v2?

- **Siêu nhẹ (~5-8 MB thay vì ~320 MB)**: Gỡ bỏ hoàn toàn Chromium và Node.js đóng gói sẵn; tận dụng WebView2 có sẵn trên Windows 10/11 và lõi Rust bản địa.
- **Tiết kiệm RAM và khởi động tức thì**: Khởi động dưới 0.5 giây, tiêu thụ RAM rất thấp khi nằm ở khay hệ thống hoặc đang quay 60 FPS.
- **Có cả bản cài đặt NSIS và bản Portable đơn tệp**: Helper quay màn hình `wgc-capture.exe` (C++20 static `/MT`) được nhúng trực tiếp vào tệp thực thi Rust, chạy ngay không cần cài Visual C++ Redistributable hay FFmpeg rời.
- **Tự động gỡ cài đặt bản cũ khi cài mới**: Trình cài đặt `SLScreen_*_x64-setup.exe` tích hợp hook `NSIS_HOOK_PREINSTALL` tự động đóng và gỡ sạch bản **OpenScreen** cũ (cả bản NSIS và bản Microsoft Store Appx) cũng như các bản **SLScreen** cũ hơn trước khi cài đặt.

---

## Tính năng chính / Key Features

- **Windows Graphics Capture (WGC) 60 FPS**: Quay toàn màn hình hoặc cửa sổ ứng dụng kèm âm thanh hệ thống (WASAPI Loopback), microphone và webcam, mã hóa phần cứng H.264 Media Foundation.
- **Theo dõi chuột 120Hz và Auto-Zoom theo Click**: Lõi Rust (`slscreen-core`) tự động gom nhóm thao tác click chuột thành các vùng zoom mượt (`1.85x`) kèm vòng sáng khi click.
- **Giao diện Crystal Aqua (Sáng và Tối)**: Bộ logo Crystal Aqua mới, hỗ trợ song ngữ **Tiếng Việt** (tự nhận diện theo hệ thống) và **Tiếng Anh**.
- **5 Studio Showcase Presets một cú nhấp** (hỗ trợ `Ctrl+Z` / `Ctrl+Y`):
  1. `Crystal Aqua Showcase (16:9)`
  2. `Reels / TikTok / Shorts (9:16)`
  3. `Minimal White Bento (16:9)`
  4. `Deep Midnight Cinema (16:9)`
  5. `Raw Fullscreen Tutorial (16:9)`
- **Máy nhắc chữ thông minh (Ẩn hoàn toàn khỏi bản ghi)**: Cửa sổ Teleprompter nổi luôn trên cùng sử dụng Win32 `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`, giúp người nói đọc kịch bản trực tiếp trên màn hình mà hoàn toàn không xuất hiện trong video quay; tích hợp bộ đếm số từ, ước tính thời lượng nói (`@ 130 WPM`) và nút chèn khung kịch bản demo 3 phần.
- **Xuất nhanh MP4 phần cứng và GIF lặp**: 3 cấu hình xuất nhanh (`YouTube / Reels 60fps`, `Discord / GitHub <10MB`, `GIF lặp cho README`), mở thư mục chứa tệp và sao chép đường dẫn trong một cú nhấp.
- **0% Telemetry**: Không gửi bất kỳ dữ liệu đo lường nào ra máy chủ bên ngoài.

---

## Cài đặt (Windows x64) / Installation

Tải trực tiếp từ trang [GitHub Releases](https://github.com/SalyyS1/SLScreen/releases/latest):

- `SLScreen_2.0.0_x64-setup.exe`: Bộ cài đặt chuẩn Windows (tự động gỡ bản OpenScreen / SLScreen cũ nếu có).
- `SLScreen-portable.exe`: Tệp chạy di động duy nhất, không cần cài đặt.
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
