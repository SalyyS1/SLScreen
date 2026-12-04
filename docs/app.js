(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // 1. Bilingual EN (default) / VI dictionary + Dark/Light Theme toggle
  // ---------------------------------------------------------------------------
  const I18N = {
    en: {
      navDraw: "Live Draw & HUD",
      navCamera: "120Hz Camera",
      navTools: "Calculators",
      navShortcuts: "Hotkeys",
      navWebStudio: "Web Studio",
      navDownload: "Download",
      themeBtnDark: "Dark",
      themeBtnLight: "Light",
      heroEyebrow: "NATIVE RUST + TAURI V2 + WINDOWS GRAPHICS CAPTURE - MIT LICENSE",
      heroTitle: "60 FPS Screen Recorder, Live Screen Annotator & 120Hz Demo Studio in ~3.1 MB.",
      heroLead:
        "Built in Rust + C++20 static WGC with zero Electron bloat. Record from a capture-hidden compact floating toolbar, draw highlights and sticky notes on screen with global hotkeys, apply 120Hz cursor-follow zoom, export streaming MP4 with audio, or launch the full Web Studio directly in your browser.",
      ctaInstaller: "Download Windows Installer (~3.1 MB)",
      ctaPortable: "Portable Single .exe (~10.4 MB)",
      ctaWebStudio: "Launch Live Web Studio (Browser)",
      ctaGithub: "GitHub Source (MIT)",
      stat1Label: "Windows x64 Installer",
      stat1Sub: "Down from ~320 MB Electron; auto-uninstalls older builds",
      stat2Label: "Capture Engine",
      stat2Sub: "Fragmented MP4 recovery + async 90s finalizer + audio",
      stat3Label: "Optical Zoom Engine",
      stat3Sub: "Critically-damped cursor-follow spring + 9:16 Reels cam",
      stat4Label: "Privacy & License",
      stat4Sub: "100% local processing, open-source MIT License",
      drawTitle: "Interactive Demo 1: Live Screen Annotation & Compact Floating HUD",
      drawSub:
        "Test SLScreen's capture-excluded floating toolbar right here. Pick any tool (or press keys 1-7), draw arrows, highlighter strokes, step numbers, or sticky notes on the canvas below, and toggle Click-Through mode.",
      drawPassBanner:
        "Click-Through Active: drawings stay pinned while mouse interacts with the app underneath",
      toolPen: "1. Pen",
      toolHighlighter: "2. Highlight",
      toolArrow: "3. Arrow",
      toolRect: "4. Box",
      toolStep: "5. Step #",
      toolNote: "6. Sticky Note",
      toolLaser: "7. Laser",
      btnPassthrough: "Click-Through",
      btnUndo: "Undo",
      btnClear: "Clear",
      hudHiddenNote: "Capture-Hidden HUD (WDA_EXCLUDEFROMCAPTURE)",
      hudTryStudio: "Open Full Studio",
      camTitle: "Interactive Demo 2: 120Hz Optical Cursor-Follow Zoom & 9:16 Reels",
      camSub:
        "Click anywhere on the simulated desktop canvas to trigger a smooth critically-damped camera glide, or toggle Auto-Tour, 9:16 vertical mode, spring feel, Spotlight Dimmer, and Privacy Blur.",
      camAspectLabel: "Aspect",
      camSpringLabel: "Spring",
      springGentle: "Gentle",
      springBalanced: "Balanced",
      springSnappy: "Snappy",
      camAutoTourOn: "Auto-Tour: ON",
      camAutoTourOff: "Auto-Tour: OFF",
      camBlurOn: "Privacy Blur: ON",
      camBlurOff: "Privacy Blur: OFF",
      camSpotLabel: "Spotlight",
      estTitle: "Export Size & Quick Publish CDN Estimator",
      estSub:
        "Estimate disk-streaming MP4 or GIF89a export sizes and verify compatibility with Catbox, Litterbox, and Discord/GitHub upload caps.",
      estDuration: "Recording Length",
      estProfile: "Preset",
      estOutSize: "Estimated Output Size",
      teleTitle: "Smart Teleprompter Speaking Timer",
      teleSub:
        "Draft your demo narration in English or Vietnamese to check exact speaking time at 130 WPM before launching the capture-hidden Teleprompter window.",
      teleWords: "words",
      keysTitle: "Global & Studio Keyboard Shortcuts",
      thKey: "Shortcut",
      thAction: "Action",
      hkRecord: "Start or Stop recording from any window (auto-opens Studio Editor on stop)",
      hkHud: "Collapse to OpenScreen-style Compact Floating HUD Bar",
      hkDraw: "Toggle Live On-Screen Draw, Highlighter & Sticky Notes overlay",
      hkPass: "Toggle Click-Through (keep drawn marks visible while clicking apps)",
      hkTools: "Switch Pen, Highlighter, Arrow, Box, Step #, Sticky Note, Laser",
      hkEditor: "Play/Pause preview or delete selected Zoom / Overlay / Caption / Speed pill",
      cmpTitle: "Electron vs SLScreen Native Rust",
      thMetric: "Metric",
      thLegacy: "Legacy Electron",
      mInstaller: "Windows x64 Installer",
      mPortable: "Single-File Portable",
      mColdStart: "Cold Startup",
      mLongExport: "3-30 Min Export RAM",
      mUpgrade: "Auto-Uninstall Older Build",
      mBrowser: "Cross-Platform Web Mode",
      devTitle: "Build & Verify From Source",
      devSub:
        "Open-source MIT codebase with automated frontend Vitest checks, Rust slscreen-core unit tests, and static C++20 WGC capture helper.",
    },
    vi: {
      navDraw: "Bút vẽ & Thanh nổi",
      navCamera: "Camera 120Hz",
      navTools: "Ước tính & Nhắc chữ",
      navShortcuts: "Phím tắt",
      navWebStudio: "Web Studio",
      navDownload: "Tải về",
      themeBtnDark: "Tối",
      themeBtnLight: "Sáng",
      heroEyebrow: "RUST NGUYÊN BẢN + TAURI V2 + WINDOWS GRAPHICS CAPTURE - GIẤY PHÉP MIT",
      heroTitle: "Quay màn hình 60 FPS, Vẽ đánh dấu trực tiếp & Studio Zoom 120Hz chỉ ~3.1 MB.",
      heroLead:
        "Viết bằng Rust + C++20 WGC tĩnh, loại bỏ hoàn toàn Electron nặng nề. Quay bằng thanh điều khiển nổi ẩn khỏi video, bật bút màu/dạ quang/ghi chú bằng phím tắt toàn cục, tự zoom bám chuột 120Hz, xuất MP4 ghi thẳng xuống đĩa kèm âm thanh hoặc chạy ngay Web Studio trên trình duyệt.",
      ctaInstaller: "Tải bộ cài Windows (~3.1 MB)",
      ctaPortable: "Bản Portable 1 tệp (~10.4 MB)",
      ctaWebStudio: "Mở Web Studio trực tiếp (Trình duyệt)",
      ctaGithub: "Mã nguồn GitHub (MIT)",
      stat1Label: "Bộ cài Windows x64",
      stat1Sub: "Giảm từ ~320 MB Electron; tự gỡ bản cũ khi cài mới",
      stat2Label: "Lõi quay màn hình",
      stat2Sub: "Tự cứu MP4 phân mảnh + đóng gói bất đồng bộ 90s + âm thanh",
      stat3Label: "Camera Zoom quang học",
      stat3Sub: "Lò xo giảm chấn tới hạn bám chuột + khung dọc 9:16 Reels",
      stat4Label: "Quyền riêng tư & Giấy phép",
      stat4Sub: "Xử lý cục bộ 100%, mã nguồn mở MIT",
      drawTitle: "Trải nghiệm 1: Bút vẽ đánh dấu trực tiếp & Thanh điều khiển nổi thu gọn",
      drawSub:
        "Dùng thử ngay thanh nổi ẩn khỏi video của SLScreen. Chọn công cụ (hoặc nhấn phím 1-7), vẽ mũi tên, tô dạ quang, đánh số bước hoặc dán ghi chú chữ ngay lên màn hình mô phỏng và thử chế độ Click xuyên qua.",
      drawPassBanner:
        "Đang bật Click xuyên qua: nét vẽ vẫn giữ nguyên trong khi chuột bấm thao tác ứng dụng bên dưới",
      toolPen: "1. Bút nét",
      toolHighlighter: "2. Dạ quang",
      toolArrow: "3. Mũi tên",
      toolRect: "4. Khung",
      toolStep: "5. Số bước",
      toolNote: "6. Ghi chú",
      toolLaser: "7. Laser",
      btnPassthrough: "Click xuyên",
      btnUndo: "Hoàn tác",
      btnClear: "Xóa hết",
      hudHiddenNote: "Thanh nổi ẩn khỏi video (WDA_EXCLUDEFROMCAPTURE)",
      hudTryStudio: "Mở Phòng dựng đầy đủ",
      camTitle: "Trải nghiệm 2: Camera Zoom bám chuột 120Hz & Khung dọc 9:16 Reels",
      camSub:
        "Bấm vào bất kỳ vị trí nào trên màn hình mô phỏng để xem lò xo camera 120Hz bám mượt theo chuột, hoặc đổi tỉ lệ 9:16, độ mượt lò xo, đèn Spotlight và che mờ bảo mật.",
      camAspectLabel: "Tỉ lệ",
      camSpringLabel: "Độ mượt",
      springGentle: "Êm dịu",
      springBalanced: "Cân bằng",
      springSnappy: "Nhanh gọn",
      camAutoTourOn: "Tự trình diễn: BẬT",
      camAutoTourOff: "Tự trình diễn: TẮT",
      camBlurOn: "Che mờ bảo mật: BẬT",
      camBlurOff: "Che mờ bảo mật: TẮT",
      camSpotLabel: "Spotlight",
      estTitle: "Ước tính dung lượng xuất & giới hạn CDN Public",
      estSub:
        "Tính nhanh dung lượng MP4 ghi thẳng xuống đĩa hoặc ảnh GIF89a và đối chiếu giới hạn Catbox, Litterbox, Discord/GitHub.",
      estDuration: "Thời lượng bản quay",
      estProfile: "Cấu hình",
      estOutSize: "Dung lượng ước tính",
      teleTitle: "Đo thời gian đọc kịch bản Teleprompter",
      teleSub:
        "Dán kịch bản tiếng Anh hoặc tiếng Việt để tính ngay số từ và thời lượng nói ở tốc độ 130 từ/phút trước khi mở cửa sổ Máy nhắc chữ ẩn khi quay.",
      teleWords: "từ",
      keysTitle: "Phím tắt toàn cục & Phòng dựng",
      thKey: "Phím tắt",
      thAction: "Chức năng",
      hkRecord: "Bắt đầu hoặc Dừng quay từ bất kỳ cửa sổ nào (tự mở Phòng dựng khi dừng)",
      hkHud: "Thu gọn thành Thanh điều khiển nổi kiểu OpenScreen",
      hkDraw: "Bật/Tắt lớp vẽ đánh dấu, dạ quang & ghi chú trực tiếp trên màn hình",
      hkPass: "Bật/Tắt Click xuyên qua (giữ nguyên nét vẽ trong khi bấm ứng dụng bên dưới)",
      hkTools: "Đổi nhanh Bút, Dạ quang, Mũi tên, Khung, Số bước, Ghi chú, Laser",
      hkEditor: "Phát/Tạm dừng hoặc xóa vùng Zoom / Đánh dấu / Phụ đề / Tốc độ đang chọn",
      cmpTitle: "So sánh Electron cũ vs SLScreen Native Rust",
      thMetric: "Tiêu chí",
      thLegacy: "Electron cũ",
      mInstaller: "Bộ cài Windows x64",
      mPortable: "Bản Portable 1 tệp",
      mColdStart: "Thời gian khởi động",
      mLongExport: "RAM khi xuất 3-30 phút",
      mUpgrade: "Tự gỡ bản cũ",
      mBrowser: "Chạy ngay trên trình duyệt",
      devTitle: "Biên dịch & Kiểm thử từ mã nguồn",
      devSub:
        "Mã nguồn mở MIT kèm bộ test tự động Vitest, Rust slscreen-core unit tests và helper C++20 WGC biên dịch tĩnh.",
    },
  };

  let locale = "en";
  try {
    const saved = localStorage.getItem("slscreen-pages-locale");
    if (saved === "vi" || saved === "en") locale = saved;
  } catch (_) {
    // ignore
  }

  let theme = "dark";
  try {
    if (localStorage.getItem("slscreen-theme") === "light") theme = "light";
  } catch (_) {
    // ignore
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", theme);
    const btn = document.getElementById("btn-theme");
    if (btn) btn.textContent = theme === "dark" ? I18N[locale].themeBtnLight : I18N[locale].themeBtnDark;
  }

  function applyLocale() {
    document.documentElement.lang = locale;
    const dict = I18N[locale];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (k && dict[k]) el.textContent = dict[k];
    });
    const langBtn = document.getElementById("btn-lang");
    if (langBtn) langBtn.textContent = locale === "en" ? "EN | VI" : "VI | EN";
    applyTheme();
    syncCamButtons();
  }

  document.getElementById("btn-lang")?.addEventListener("click", () => {
    locale = locale === "en" ? "vi" : "en";
    try {
      localStorage.setItem("slscreen-pages-locale", locale);
    } catch (_) {}
    applyLocale();
  });

  document.getElementById("btn-theme")?.addEventListener("click", () => {
    theme = theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("slscreen-theme", theme);
    } catch (_) {}
    applyTheme();
  });

  // ---------------------------------------------------------------------------
  // 2. Shared realistic app backdrop drawn onto both interactive canvases
  // ---------------------------------------------------------------------------
  function drawMockDesktopApp(ctx, w, h, activeCardIdx) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#081724");
    g.addColorStop(1, "#0f293e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Sidebar
    const railW = Math.round(w * 0.22);
    ctx.fillStyle = "#0a1c2b";
    ctx.fillRect(0, 0, railW, h);
    ctx.fillStyle = "#1b3a52";
    ctx.fillRect(railW, 0, 1, h);

    ctx.fillStyle = "#e6f6ff";
    ctx.font = "700 18px system-ui, sans-serif";
    ctx.fillText("SLScreen Studio", 22, 38);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "600 11px monospace";
    ctx.fillText("Rust + WGC 60 FPS", 22, 58);

    const navItems = ["1. Capture Sources", "2. Compact HUD", "3. Live Annotate", "4. 120Hz Zoom", "5. Quick Publish"];
    navItems.forEach((label, idx) => {
      const y = 86 + idx * 44;
      const isHot = idx === activeCardIdx;
      ctx.fillStyle = isHot ? "rgba(34, 211, 238, 0.2)" : "#102436";
      ctx.beginPath();
      ctx.roundRect(16, y, railW - 32, 34, 8);
      ctx.fill();
      if (isHot) {
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = isHot ? "#ffffff" : "#9dc0d4";
      ctx.font = "600 12.5px system-ui, sans-serif";
      ctx.fillText(label, 28, y + 21);
    });

    // Main dashboard cards
    const mx = railW + 26;
    const mw = w - mx - 26;
    const cards = [
      { x: mx, y: 26, cw: mw * 0.48, ch: 142, title: "Compact Floating HUD", kpi: "WDA_EXCLUDEFROMCAPTURE", sub: "Ctrl+Shift+M - invisible in video" },
      { x: mx + mw * 0.52, y: 26, cw: mw * 0.48, ch: 142, title: "Live Screen Annotator", kpi: "7 Tools + Click-Through", sub: "Ctrl+Shift+D - draw & pin sticky notes" },
      { x: mx, y: 188, cw: mw, ch: 126, title: "StreamTarget MP4 Pipeline", kpi: "1080p60 + AAC Audio", sub: "Direct-to-disk muxing keeps WebView RAM under 16 MB on 30-min takes" },
      { x: mx, y: 334, cw: mw, ch: 132, title: "API & Secret Credential Line", kpi: "PUBLISH_TOKEN=sl_live_98f3a1c20b7e4d12", sub: "Automatically masked with zoom-locked Privacy Blur" },
    ];

    cards.forEach((c, idx) => {
      const hot = idx === activeCardIdx;
      ctx.fillStyle = hot ? "#123047" : "#0e2234";
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.cw, c.ch, 12);
      ctx.fill();
      ctx.strokeStyle = hot ? "#22d3ee" : "#1d3d56";
      ctx.lineWidth = hot ? 2 : 1;
      ctx.stroke();

      ctx.fillStyle = "#84a8be";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillText(c.title.toUpperCase(), c.x + 18, c.y + 30);

      ctx.fillStyle = idx === 3 ? "#facc15" : "#e8f6fc";
      ctx.font = "700 19px monospace";
      ctx.fillText(c.kpi, c.x + 18, c.y + 68, c.cw - 36);

      ctx.fillStyle = "#8fb4c9";
      ctx.font = "500 12.5px system-ui, sans-serif";
      ctx.fillText(c.sub, c.x + 18, c.y + 102, c.cw - 36);
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Interactive Demo 1: Live Screen Drawing & Compact HUD Playground
  // ---------------------------------------------------------------------------
  const drawCanvas = document.getElementById("draw-demo-canvas");
  const drawCtx = drawCanvas ? drawCanvas.getContext("2d") : null;
  const drawNoteBox = document.getElementById("draw-note-box");
  const drawNoteInput = document.getElementById("draw-note-input");
  const drawPassBanner = document.getElementById("draw-passthrough-banner");

  let drawTool = "pen";
  let drawColor = "#ff3b5c";
  let drawPassthrough = false;
  let drawStepNum = 1;
  let drawItems = [
    { kind: "arrow", color: "#facc15", x1: 420, y1: 150, x2: 650, y2: 96 },
    { kind: "step", color: "#22d3ee", x: 668, y: 88, num: 1 },
    { kind: "note", color: "#4ade80", x: 696, y: 196, text: "Draw live on screen with Ctrl+Shift+D!" },
  ];
  drawStepNum = 2;
  let drawDraft = null;
  let drawDown = false;
  let drawLaser = [];
  let pendingNotePos = null;

  function canvasCoords(canvas, ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  }

  function renderDrawItem(ctx, item) {
    ctx.save();
    if (item.kind === "pen" || item.kind === "highlighter") {
      if (item.points.length < 2) {
        ctx.restore();
        return;
      }
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.kind === "highlighter" ? 24 : 4.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.globalAlpha = item.kind === "highlighter" ? 0.36 : 0.96;
      ctx.beginPath();
      ctx.moveTo(item.points[0].x, item.points[0].y);
      for (let i = 1; i < item.points.length; i++) {
        ctx.lineTo(item.points[i].x, item.points[i].y);
      }
      ctx.stroke();
    } else if (item.kind === "arrow") {
      const ang = Math.atan2(item.y2 - item.y1, item.x2 - item.x1);
      const head = 16;
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2 - Math.cos(ang) * 10, item.y2 - Math.sin(ang) * 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(item.x2, item.y2);
      ctx.lineTo(item.x2 - head * Math.cos(ang - Math.PI / 6), item.y2 - head * Math.sin(ang - Math.PI / 6));
      ctx.lineTo(item.x2 - head * Math.cos(ang + Math.PI / 6), item.y2 - head * Math.sin(ang + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === "rect") {
      const rx = Math.min(item.x1, item.x2);
      const ry = Math.min(item.y1, item.y2);
      const rw = Math.abs(item.x2 - item.x1);
      const rh = Math.abs(item.y2 - item.y1);
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 10);
      ctx.stroke();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = item.color;
      ctx.fill();
    } else if (item.kind === "step") {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(item.x, item.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.fillStyle = item.color === "#ffffff" || item.color === "#facc15" ? "#07131c" : "#ffffff";
      ctx.font = "800 15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(item.num), item.x, item.y + 1);
    } else if (item.kind === "note") {
      ctx.font = "600 14px system-ui, sans-serif";
      const tw = ctx.measureText(item.text).width;
      const bw = Math.min(340, Math.max(140, tw + 28));
      const bh = 38;
      ctx.fillStyle = "rgba(8, 22, 34, 0.94)";
      ctx.beginPath();
      ctx.roundRect(item.x, item.y, bw, bh, 9);
      ctx.fill();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.roundRect(item.x, item.y, 5, bh, 4);
      ctx.fill();
      ctx.fillStyle = "#eef8ff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(item.text, item.x + 14, item.y + bh / 2 + 1, bw - 22);
    }
    ctx.restore();
  }

  function setDrawTool(nextTool) {
    drawTool = nextTool;
    drawPassthrough = false;
    drawPassBanner?.classList.add("hidden");
    document.getElementById("sim-btn-pass")?.classList.remove("active");
    document.querySelectorAll("#sim-hud-tools [data-tool]").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tool") === drawTool);
    });
    if (drawCanvas) drawCanvas.style.cursor = drawTool === "note" ? "text" : "crosshair";
  }

  document.querySelectorAll("#sim-hud-tools [data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => setDrawTool(btn.getAttribute("data-tool") || "pen"));
  });

  document.querySelectorAll("#sim-hud-colors [data-color]").forEach((btn) => {
    btn.addEventListener("click", () => {
      drawColor = btn.getAttribute("data-color") || "#ff3b5c";
      document.querySelectorAll("#sim-hud-colors [data-color]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
    });
  });

  document.getElementById("sim-btn-pass")?.addEventListener("click", (e) => {
    drawPassthrough = !drawPassthrough;
    e.currentTarget.classList.toggle("active", drawPassthrough);
    drawPassBanner?.classList.toggle("hidden", !drawPassthrough);
    if (drawCanvas) drawCanvas.style.cursor = drawPassthrough ? "default" : "crosshair";
  });

  document.getElementById("sim-btn-undo")?.addEventListener("click", () => {
    const popped = drawItems.pop();
    if (popped && popped.kind === "step") drawStepNum = Math.max(1, drawStepNum - 1);
  });

  document.getElementById("sim-btn-clear")?.addEventListener("click", () => {
    drawItems = [];
    drawStepNum = 1;
    drawDraft = null;
  });

  function commitDemoNote() {
    if (!pendingNotePos || !drawNoteInput) return;
    const text = drawNoteInput.value.trim();
    if (text) {
      drawItems.push({ kind: "note", color: drawColor, x: pendingNotePos.x, y: pendingNotePos.y, text });
    }
    pendingNotePos = null;
    drawNoteInput.value = "";
    drawNoteBox?.classList.add("hidden");
  }

  drawNoteInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitDemoNote();
    } else if (e.key === "Escape") {
      pendingNotePos = null;
      drawNoteBox?.classList.add("hidden");
    }
  });

  drawCanvas?.addEventListener("pointerdown", (e) => {
    if (drawPassthrough || e.button !== 0) return;
    const pt = canvasCoords(drawCanvas, e);
    if (drawTool === "note") {
      commitDemoNote();
      pendingNotePos = pt;
      if (drawNoteBox && drawNoteInput) {
        drawNoteBox.style.left = `${Math.min(72, Math.max(4, (pt.x / drawCanvas.width) * 100))}%`;
        drawNoteBox.style.top = `${Math.min(76, Math.max(6, (pt.y / drawCanvas.height) * 100))}%`;
        drawNoteBox.classList.remove("hidden");
        drawNoteInput.focus();
      }
      return;
    }
    if (drawTool === "step") {
      drawItems.push({ kind: "step", color: drawColor, x: pt.x, y: pt.y, num: drawStepNum++ });
      return;
    }
    drawDown = true;
    drawCanvas.setPointerCapture(e.pointerId);
    if (drawTool === "laser") {
      drawLaser.push({ x: pt.x, y: pt.y, t: performance.now() });
    } else if (drawTool === "pen" || drawTool === "highlighter") {
      drawDraft = { kind: drawTool, color: drawColor, points: [pt] };
    } else {
      drawDraft = { kind: drawTool, color: drawColor, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    }
  });

  drawCanvas?.addEventListener("pointermove", (e) => {
    if (!drawDown) return;
    const pt = canvasCoords(drawCanvas, e);
    if (drawTool === "laser") {
      drawLaser.push({ x: pt.x, y: pt.y, t: performance.now() });
    } else if (drawDraft && (drawDraft.kind === "pen" || drawDraft.kind === "highlighter")) {
      drawDraft.points.push(pt);
    } else if (drawDraft) {
      drawDraft.x2 = pt.x;
      drawDraft.y2 = pt.y;
    }
  });

  drawCanvas?.addEventListener("pointerup", () => {
    if (!drawDown) return;
    drawDown = false;
    if (drawDraft) {
      drawItems.push(drawDraft);
      drawDraft = null;
    }
  });

  window.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const map = { 1: "pen", 2: "highlighter", 3: "arrow", 4: "rect", 5: "step", 6: "note", 7: "laser" };
    if (map[e.key]) setDrawTool(map[e.key]);
  });

  // ---------------------------------------------------------------------------
  // 4. Interactive Demo 2: 120Hz Critically-Damped Optical Camera Simulator
  // ---------------------------------------------------------------------------
  const camCanvas = document.getElementById("camera-demo-canvas");
  const camCtx = camCanvas ? camCanvas.getContext("2d") : null;
  const offscreen = document.createElement("canvas");
  offscreen.width = 1080;
  offscreen.height = 540;
  const offCtx = offscreen.getContext("2d");

  let camAspect = "16:9";
  let camSpringMode = "balanced";
  let camAutoTour = true;
  let camBlurOn = true;
  let camSpotlight = 0.24;

  const camState = {
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    zoom: 1.0,
    vz: 0,
    targetX: 0.5,
    targetY: 0.5,
    targetZoom: 1.0,
    cursorX: 0.5,
    cursorY: 0.5,
    rippleAt: 0,
    tourStep: 0,
    lastTourSwitch: performance.now(),
  };

  const TOUR_POINTS = [
    { x: 0.42, y: 0.22, z: 1.78, card: 0, caption: "Step 1/3: Compact Floating HUD invisible in recordings" },
    { x: 0.78, y: 0.22, z: 1.82, card: 1, caption: "Step 2/3: Live 7-tool Annotator & Sticky Notes (Ctrl+Shift+D)" },
    { x: 0.54, y: 0.72, z: 1.72, card: 3, caption: "Step 3/3: Zoom-Locked Privacy Blur shields API tokens" },
  ];

  function syncCamButtons() {
    const dict = I18N[locale];
    const tBtn = document.getElementById("cam-btn-tour");
    const bBtn = document.getElementById("cam-btn-blur");
    if (tBtn) tBtn.textContent = camAutoTour ? dict.camAutoTourOn : dict.camAutoTourOff;
    if (bBtn) bBtn.textContent = camBlurOn ? dict.camBlurOn : dict.camBlurOff;
  }

  document.querySelectorAll("[data-aspect]").forEach((btn) => {
    btn.addEventListener("click", () => {
      camAspect = btn.getAttribute("data-aspect") || "16:9";
      document.querySelectorAll("[data-aspect]").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  document.querySelectorAll("[data-spring]").forEach((btn) => {
    btn.addEventListener("click", () => {
      camSpringMode = btn.getAttribute("data-spring") || "balanced";
      document.querySelectorAll("[data-spring]").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  document.getElementById("cam-btn-tour")?.addEventListener("click", (e) => {
    camAutoTour = !camAutoTour;
    e.currentTarget.classList.toggle("active", camAutoTour);
    syncCamButtons();
  });

  document.getElementById("cam-btn-blur")?.addEventListener("click", (e) => {
    camBlurOn = !camBlurOn;
    e.currentTarget.classList.toggle("active", camBlurOn);
    syncCamButtons();
  });

  document.getElementById("cam-spot-range")?.addEventListener("input", (e) => {
    camSpotlight = Number(e.target.value) / 100;
  });

  camCanvas?.addEventListener("pointerdown", (e) => {
    const pt = canvasCoords(camCanvas, e);
    camAutoTour = false;
    document.getElementById("cam-btn-tour")?.classList.remove("active");
    syncCamButtons();
    camState.targetX = Math.max(0.08, Math.min(0.92, pt.x / camCanvas.width));
    camState.targetY = Math.max(0.08, Math.min(0.92, pt.y / camCanvas.height));
    camState.targetZoom = camState.targetZoom > 1.3 ? 1.85 : 1.8;
    camState.cursorX = camState.targetX;
    camState.cursorY = camState.targetY;
    camState.rippleAt = performance.now();
  });

  // ---------------------------------------------------------------------------
  // 5. Export Size & Teleprompter Calculators
  // ---------------------------------------------------------------------------
  let activeProfile = "1080p60";
  const PROFILE_SPECS = {
    "1080p60": { mbps: 12, fps: 60 },
    "720p30": { mbps: 5, fps: 30 },
    discord: { mbps: 2.5, fps: 30 },
    gif: { mbps: 3.2, fps: 15 },
  };

  function updateEstimator() {
    const durEl = document.getElementById("est-dur");
    if (!durEl) return;
    const secs = Number(durEl.value);
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    const label = document.getElementById("est-dur-label");
    if (label) label.textContent = `${m}m ${String(s).padStart(2, "0")}s`;

    const spec = PROFILE_SPECS[activeProfile] || PROFILE_SPECS["1080p60"];
    const sizeMb = ((spec.mbps + 0.128) * secs) / 8;
    const frames = Math.round(secs * spec.fps);

    const outEl = document.getElementById("est-size-mb");
    const subEl = document.getElementById("est-frames-sub");
    if (outEl) outEl.textContent = `${sizeMb.toFixed(1)} MB`;
    if (subEl) subEl.textContent = `${frames.toLocaleString()} frames - StreamTarget RAM < 16 MB`;

    const badgesEl = document.getElementById("est-cdn-badges");
    if (badgesEl) {
      const checks = [
        { name: "Discord / GitHub (10 MB)", ok: sizeMb <= 10 },
        { name: "Catbox CDN (200 MB)", ok: sizeMb <= 200 },
        { name: "Litterbox (1 GB)", ok: sizeMb <= 1024 },
      ];
      badgesEl.innerHTML = checks
        .map(
          (c) =>
            `<span class="cdn-badge ${c.ok ? "ok" : "warn"}">${c.name}: ${c.ok ? "READY" : "OVER LIMIT"}</span>`,
        )
        .join("");
    }
  }

  document.getElementById("est-dur")?.addEventListener("input", updateEstimator);
  document.querySelectorAll("[data-profile]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeProfile = btn.getAttribute("data-profile") || "1080p60";
      document.querySelectorAll("[data-profile]").forEach((b) => b.classList.toggle("active", b === btn));
      updateEstimator();
    });
  });

  function updateTeleprompterMeter() {
    const ta = document.getElementById("tele-input");
    if (!ta) return;
    const words = ta.value.trim() ? ta.value.trim().split(/\s+/).filter(Boolean).length : 0;
    const secs = words === 0 ? 0 : Math.max(1, Math.round((words / 130) * 60));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    const fmt = secs === 0 ? "0s" : mins === 0 ? `~${secs}s` : `~${mins}m ${rem}s`;
    const wEl = document.getElementById("tele-words");
    const tEl = document.getElementById("tele-time");
    if (wEl) wEl.textContent = String(words);
    if (tEl) tEl.textContent = fmt;
  }
  document.getElementById("tele-input")?.addEventListener("input", updateTeleprompterMeter);

  // ---------------------------------------------------------------------------
  // 6. Main 60 FPS Animation Loop (HUD Clock + Draw Canvas + 120Hz Camera Demo)
  // ---------------------------------------------------------------------------
  let lastFrame = performance.now();
  const hudStart = performance.now() - 14_000;

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    // Live HUD recording clock
    const hudClock = document.getElementById("sim-hud-clock");
    if (hudClock) {
      const s = Math.floor((now - hudStart) / 1000);
      hudClock.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    }

    // Draw Demo 1
    if (drawCtx && drawCanvas) {
      drawMockDesktopApp(drawCtx, drawCanvas.width, drawCanvas.height, 1);
      for (const item of drawItems) renderDrawItem(drawCtx, item);
      if (drawDraft) renderDrawItem(drawCtx, drawDraft);
      drawLaser = drawLaser.filter((p) => now - p.t < 850);
      if (drawLaser.length > 1) {
        drawCtx.save();
        for (let i = 1; i < drawLaser.length; i++) {
          const age = (now - drawLaser[i].t) / 850;
          drawCtx.beginPath();
          drawCtx.moveTo(drawLaser[i - 1].x, drawLaser[i - 1].y);
          drawCtx.lineTo(drawLaser[i].x, drawLaser[i].y);
          drawCtx.strokeStyle = drawColor;
          drawCtx.globalAlpha = Math.max(0, 1 - age) * 0.85;
          drawCtx.lineWidth = Math.max(2, (1 - age) * 10);
          drawCtx.lineCap = "round";
          drawCtx.stroke();
        }
        drawCtx.restore();
      }
    }

    // Draw Demo 2 (120Hz critically-damped optical camera)
    if (camCtx && camCanvas && offCtx) {
      if (camAutoTour && now - camState.lastTourSwitch > 2800) {
        camState.lastTourSwitch = now;
        camState.tourStep = (camState.tourStep + 1) % TOUR_POINTS.length;
        const tp = TOUR_POINTS[camState.tourStep];
        camState.targetX = tp.x;
        camState.targetY = tp.y;
        camState.targetZoom = tp.z;
        camState.cursorX = tp.x;
        camState.cursorY = tp.y;
        camState.rippleAt = now;
      }

      const omega = camSpringMode === "gentle" ? 5.2 : camSpringMode === "snappy" ? 11.2 : 7.8;
      const step = (pos, vel, tgt) => {
        const acc = (tgt - pos) * omega * omega - 2 * omega * vel;
        const nv = vel + acc * dt;
        return [pos + nv * dt, nv];
      };
      [camState.x, camState.vx] = step(camState.x, camState.vx, camState.targetX);
      [camState.y, camState.vy] = step(camState.y, camState.vy, camState.targetY);
      [camState.zoom, camState.vz] = step(camState.zoom, camState.vz, camState.targetZoom);

      const activeTour = TOUR_POINTS[camState.tourStep];
      drawMockDesktopApp(offCtx, offscreen.width, offscreen.height, activeTour.card);

      // Privacy Blur over row 4 API token inside offscreen source so it locks to zoom
      if (camBlurOn) {
        offCtx.save();
        offCtx.fillStyle = "rgba(9, 22, 34, 0.97)";
        offCtx.beginPath();
        offCtx.roundRect(274, 382, 430, 32, 7);
        offCtx.fill();
        offCtx.strokeStyle = "rgba(56, 189, 248, 0.65)";
        offCtx.lineWidth = 1.5;
        offCtx.stroke();
        offCtx.fillStyle = "#e0f7ff";
        offCtx.font = "700 11px system-ui, sans-serif";
        offCtx.fillText("PRIVACY BLUR - TOKEN MASKED", 398, 402);
        offCtx.restore();
      }

      const cw = camCanvas.width;
      const ch = camCanvas.height;
      const bgGrad = camCtx.createLinearGradient(0, 0, cw, ch);
      bgGrad.addColorStop(0, "#06233b");
      bgGrad.addColorStop(1, "#06b6d4");
      camCtx.fillStyle = bgGrad;
      camCtx.fillRect(0, 0, cw, ch);

      const frameW = camAspect === "9:16" ? 280 : cw - 84;
      const frameH = camAspect === "9:16" ? ch - 44 : ch - 68;
      const fx = Math.round((cw - frameW) / 2);
      const fy = Math.round((ch - frameH) / 2);

      camCtx.save();
      camCtx.shadowColor = "rgba(2, 10, 18, 0.65)";
      camCtx.shadowBlur = 32;
      camCtx.beginPath();
      camCtx.roundRect(fx, fy, frameW, frameH, 14);
      camCtx.fillStyle = "#08141e";
      camCtx.fill();
      camCtx.restore();

      camCtx.save();
      camCtx.beginPath();
      camCtx.roundRect(fx, fy, frameW, frameH, 14);
      camCtx.clip();

      const z = Math.max(1.0, camState.zoom);
      const drawW = frameW * z;
      const drawH = (camAspect === "9:16" ? frameH * 1.15 : frameH) * z;
      const minX = fx + frameW - drawW;
      const minY = fy + frameH - drawH;
      const dx = Math.max(minX, Math.min(fx, fx + frameW * 0.5 - camState.x * drawW));
      const dy = Math.max(minY, Math.min(fy, fy + frameH * 0.5 - camState.y * drawH));

      camCtx.drawImage(offscreen, dx, dy, drawW, drawH);

      const curPx = dx + camState.cursorX * drawW;
      const curPy = dy + camState.cursorY * drawH;

      // Spotlight dimmer
      if (camSpotlight > 0.01) {
        const sg = camCtx.createRadialGradient(curPx, curPy, 90, curPx, curPy, Math.max(frameW, frameH) * 0.65);
        sg.addColorStop(0, "rgba(4, 12, 20, 0)");
        sg.addColorStop(1, `rgba(4, 12, 20, ${camSpotlight.toFixed(2)})`);
        camCtx.fillStyle = sg;
        camCtx.fillRect(fx, fy, frameW, frameH);
      }

      // Click ripple
      const rippleAge = (now - camState.rippleAt) / 420;
      if (rippleAge >= 0 && rippleAge < 1) {
        camCtx.beginPath();
        camCtx.arc(curPx, curPy, 10 + rippleAge * 28, 0, Math.PI * 2);
        camCtx.strokeStyle = `rgba(34, 211, 238, ${(1 - rippleAge).toFixed(2)})`;
        camCtx.lineWidth = 2.5;
        camCtx.stroke();
      }

      // Studio vector pointer
      camCtx.save();
      camCtx.translate(curPx, curPy);
      camCtx.beginPath();
      camCtx.moveTo(0, 0);
      camCtx.lineTo(0, 20);
      camCtx.lineTo(5, 16);
      camCtx.lineTo(9, 23);
      camCtx.lineTo(12, 21);
      camCtx.lineTo(8, 14);
      camCtx.lineTo(14, 14);
      camCtx.closePath();
      camCtx.fillStyle = "#0f172a";
      camCtx.fill();
      camCtx.lineWidth = 2;
      camCtx.strokeStyle = "#ffffff";
      camCtx.stroke();
      camCtx.restore();

      // Step-badge caption pill
      const cap = activeTour.caption;
      const colonIdx = cap.indexOf(":");
      const badge = colonIdx > 0 ? cap.slice(0, colonIdx) : "Live";
      const bodyText = colonIdx > 0 ? cap.slice(colonIdx + 1).trim() : cap;
      camCtx.font = "700 12px system-ui, sans-serif";
      const bw = camCtx.measureText(badge).width + 18;
      const tw = camCtx.measureText(bodyText).width;
      const pillW = Math.min(frameW - 24, bw + tw + 30);
      const px = fx + (frameW - pillW) / 2;
      const py = fy + frameH - 42;
      camCtx.fillStyle = "rgba(6, 18, 28, 0.9)";
      camCtx.beginPath();
      camCtx.roundRect(px, py, pillW, 30, 99);
      camCtx.fill();
      camCtx.fillStyle = "#0891b2";
      camCtx.beginPath();
      camCtx.roundRect(px + 5, py + 5, bw, 20, 99);
      camCtx.fill();
      camCtx.fillStyle = "#ffffff";
      camCtx.textBaseline = "middle";
      camCtx.fillText(badge, px + 14, py + 15.5);
      camCtx.fillStyle = "#eef8ff";
      camCtx.fillText(bodyText, px + bw + 14, py + 15.5, Math.max(40, pillW - bw - 22));
      camCtx.restore();
    }

    requestAnimationFrame(tick);
  }

  applyLocale();
  updateEstimator();
  updateTeleprompterMeter();
  requestAnimationFrame(tick);
})();
