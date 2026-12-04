import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { CursorSample, StudioProject } from "../types";
import { DEFAULT_APPEARANCE } from "./presets";

function drawWorkspaceFrame(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	progress: number,
): void {
	// Clean dark Crystal IDE workspace backdrop
	const bg = ctx.createLinearGradient(0, 0, w, h);
	bg.addColorStop(0, "#08141f");
	bg.addColorStop(1, "#0d2233");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, w, h);

	// Top IDE chrome
	ctx.fillStyle = "#0a1a28";
	ctx.fillRect(0, 0, w, 46);
	ctx.fillStyle = "#193549";
	ctx.fillRect(0, 45, w, 1);

	const dots = ["#ff5f57", "#febc2e", "#28c840"];
	for (let i = 0; i < 3; i++) {
		ctx.beginPath();
		ctx.arc(24 + i * 18, 23, 5.5, 0, Math.PI * 2);
		ctx.fillStyle = dots[i];
		ctx.fill();
	}

	ctx.fillStyle = "#9ec5d8";
	ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("SLScreen Studio Workspace - src/publisher.rs", 96, 28);

	// Top-right action button
	const btnPulse = progress > 0.52 && progress < 0.72;
	ctx.fillStyle = btnPulse ? "#22d3ee" : "#0891b2";
	ctx.beginPath();
	ctx.roundRect(w - 196, 10, 174, 26, 7);
	ctx.fill();
	ctx.fillStyle = btnPulse ? "#04212e" : "#ffffff";
	ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("Deploy Release v2.1", w - 172, 27);

	// Left sidebar explorer
	ctx.fillStyle = "#0a1926";
	ctx.fillRect(0, 46, 224, h - 46);
	ctx.fillStyle = "#193549";
	ctx.fillRect(223, 46, 1, h - 46);

	ctx.fillStyle = "#6fa0b8";
	ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("WORKSPACE FILES", 18, 76);

	const files = [
		"crates/slscreen-core/publish.rs",
		"src-tauri/src/recorder.rs",
		"src-tauri/src/publisher.rs",
		"src/lib/compositor.ts",
		"src/components/QuickPublish.tsx",
		".env.production",
	];
	files.forEach((f, idx) => {
		const y = 96 + idx * 32;
		if (idx === 0 || (progress > 0.35 && idx === 5)) {
			ctx.fillStyle = "rgba(34, 211, 238, 0.14)";
			ctx.beginPath();
			ctx.roundRect(10, y - 16, 204, 26, 6);
			ctx.fill();
		}
		ctx.fillStyle = idx === 5 ? "#fbbf24" : "#cde8f4";
		ctx.font = "500 12px monospace";
		ctx.fillText(f.slice(0, 26), 18, y);
	});

	// Code editor pane
	const edX = 244;
	const edY = 64;
	const edW = 620;
	const edH = 380;
	ctx.fillStyle = "#0c1f2e";
	ctx.beginPath();
	ctx.roundRect(edX, edY, edW, edH, 12);
	ctx.fill();
	ctx.strokeStyle = "#1d3d54";
	ctx.lineWidth = 1;
	ctx.stroke();

	const codeLines = [
		"pub fn build_multipart_upload(provider: &str, bytes: &[u8]) {",
		'    let endpoint = "https://catbox.moe/user/api.php";',
		"    let payload = MultipartPayload::new(endpoint, bytes);",
		"    // Native Rust TLS upload - zero Electron overhead",
		"    let public_url = post_multipart(&payload)?;",
		"    clipboard::write_text(&public_url)?;",
		"}",
		"",
		"# .env.production (Protected by Zoom-Locked Privacy Blur)",
		"API_SECRET_KEY = ghp_9X72kLmN4pQrStUvWxYz0192837465",
		"CLOUDFLARE_R2_TOKEN = cf_live_84729104829104829104",
	];
	codeLines.forEach((line, idx) => {
		const ly = edY + 34 + idx * 30;
		ctx.fillStyle = "#486b80";
		ctx.font = "500 12px monospace";
		ctx.fillText(String(idx + 1).padStart(2, " "), edX + 16, ly);
		if (line.startsWith("API_SECRET") || line.startsWith("CLOUDFLARE_R2")) {
			ctx.fillStyle = "#fca5a5";
		} else if (line.trim().startsWith("//") || line.trim().startsWith("#")) {
			ctx.fillStyle = "#648ea3";
		} else if (line.includes("pub fn")) {
			ctx.fillStyle = "#38bdf8";
		} else {
			ctx.fillStyle = "#dff4fc";
		}
		ctx.font = "500 13px monospace";
		ctx.fillText(line, edX + 48, ly);
	});

	// Right metrics card (highlighted by Callout overlay)
	const cardX = 884;
	const cardY = 64;
	const cardW = 374;
	const cardH = 380;
	ctx.fillStyle = "#0c1f2e";
	ctx.beginPath();
	ctx.roundRect(cardX, cardY, cardW, cardH, 12);
	ctx.fill();
	ctx.strokeStyle = "#1d3d54";
	ctx.stroke();

	ctx.fillStyle = "#22d3ee";
	ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("NATIVE RUST + TAURI v2 BENCHMARK", cardX + 20, cardY + 34);

	ctx.fillStyle = "#ffffff";
	ctx.font = "700 36px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("2.44 MB", cardX + 20, cardY + 86);
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "500 13px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("Windows x64 NSIS Setup (vs 320 MB Electron)", cardX + 20, cardY + 112);

	// Animated bar chart
	const bars = [
		{ label: "Setup Size", pct: 0.96, val: "2.44 MB" },
		{ label: "Idle RAM", pct: 0.88, val: "38 MB" },
		{ label: "WGC 60 FPS", pct: 0.99, val: "0.4% Drop" },
		{ label: "Cold Boot", pct: 0.92, val: "0.35s" },
	];
	bars.forEach((b, idx) => {
		const by = cardY + 150 + idx * 54;
		ctx.fillStyle = "#cde8f4";
		ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
		ctx.fillText(b.label, cardX + 20, by);
		ctx.fillStyle = "#22d3ee";
		ctx.fillText(b.val, cardX + cardW - 88, by);

		ctx.fillStyle = "#152d40";
		ctx.beginPath();
		ctx.roundRect(cardX + 20, by + 10, cardW - 40, 12, 6);
		ctx.fill();

		const animFill = Math.min(1, progress * 2.2) * b.pct;
		ctx.fillStyle = "#06b6d4";
		ctx.beginPath();
		ctx.roundRect(cardX + 20, by + 10, Math.max(12, (cardW - 40) * animFill), 12, 6);
		ctx.fill();
	});

	// Bottom terminal pane
	const termX = 244;
	const termY = 464;
	const termW = 1014;
	const termH = 232;
	ctx.fillStyle = "#07121b";
	ctx.beginPath();
	ctx.roundRect(termX, termY, termW, termH, 12);
	ctx.fill();
	ctx.strokeStyle = "#1d3d54";
	ctx.stroke();

	ctx.fillStyle = "#22d3ee";
	ctx.font = "700 12px monospace";
	ctx.fillText("TERMINAL - cargo tauri build --bundles nsis", termX + 18, termY + 28);

	const logs = [
		"$ cargo test --manifest-path crates/slscreen-core/Cargo.toml",
		"   test result: ok. 14 passed; 0 failed; finished in 0.01s",
		"$ pnpm tauri build --bundles nsis",
		"   Compiling slscreen v2.1.0 (Rust + WebView2 + embedded wgc-capture.exe)",
		"   Finished `release` profile [optimized] -> SLScreen_2.1.0_x64-setup.exe (2.44 MB)",
		"$ slscreen publish --provider catbox --copy-link",
		"   Uploaded -> https://files.catbox.moe/slscreen-v21.mp4 (Copied to clipboard)",
	];
	const visibleCount = Math.min(logs.length, Math.max(2, Math.floor(progress * (logs.length + 2))));
	for (let i = 0; i < visibleCount; i++) {
		const ly = termY + 60 + i * 24;
		ctx.fillStyle = logs[i].startsWith("$")
			? "#38bdf8"
			: logs[i].includes("https://")
				? "#34d399"
				: "#b8d7e6";
		ctx.font = "500 13px monospace";
		ctx.fillText(logs[i], termX + 18, ly);
	}
}

function buildSampleCursorSamples(durationMs: number): CursorSample[] {
	const samples: CursorSample[] = [];
	const stepMs = 40;
	for (let t = 0; t <= durationMs; t += stepMs) {
		const p = t / durationMs;
		let nx = 0.25;
		let ny = 0.28;
		let clicked = false;

		if (p < 0.22) {
			const k = p / 0.22;
			nx = 0.22 + k * 0.24;
			ny = 0.34 + k * 0.14;
		} else if (p < 0.45) {
			const k = (p - 0.22) / 0.23;
			nx = 0.46 + k * 0.34;
			ny = 0.48 - k * 0.24;
			if (Math.abs(p - 0.24) < 0.012) clicked = true;
		} else if (p < 0.72) {
			const k = (p - 0.45) / 0.27;
			nx = 0.8 - k * 0.22;
			ny = 0.24 + k * 0.56;
			if (Math.abs(p - 0.56) < 0.012) clicked = true;
		} else {
			// Intentional idle stretch at end so Smart Pace has a real gap to detect
			nx = 0.58;
			ny = 0.8;
		}

		samples.push({
			tMs: t,
			x: Math.round(nx * 1280),
			y: Math.round(ny * 720),
			normX: nx,
			normY: ny,
			clicked,
		});
	}
	return samples;
}

async function renderSampleVideoBlobUrl(durationSec = 8, fps = 30): Promise<string> {
	const width = 1280;
	const height = 720;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return "";

	const totalFrames = durationSec * fps;

	if (typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined") {
		try {
			const target = new ArrayBufferTarget();
			const muxer = new Muxer({
				target,
				video: { codec: "avc", width, height },
				fastStart: "in-memory",
			});
			let codec = "avc1.640028";
			const support = await VideoEncoder.isConfigSupported({
				codec,
				width,
				height,
				bitrate: 4_000_000,
				framerate: fps,
			});
			if (!support.supported) codec = "avc1.42001f";

			const encoder = new VideoEncoder({
				output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
				error: () => {},
			});
			encoder.configure({
				codec,
				width,
				height,
				bitrate: 4_000_000,
				framerate: fps,
			});

			const frameUs = Math.round(1_000_000 / fps);
			for (let i = 0; i < totalFrames; i++) {
				drawWorkspaceFrame(ctx, width, height, i / Math.max(1, totalFrames - 1));
				const frame = new VideoFrame(canvas, {
					timestamp: i * frameUs,
					duration: frameUs,
				});
				encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
				frame.close();
				while (encoder.encodeQueueSize > 8) {
					await new Promise((r) => setTimeout(r, 4));
				}
			}
			await encoder.flush();
			encoder.close();
			muxer.finalize();
			const blob = new Blob([target.buffer], { type: "video/mp4" });
			return URL.createObjectURL(blob);
		} catch {
			// Fall through to canvas image fallback
		}
	}

	drawWorkspaceFrame(ctx, width, height, 0.55);
	return "";
}

export async function createSampleDemoProject(locale: "vi" | "en"): Promise<StudioProject> {
	const durationMs = 8000;
	const videoPath = await renderSampleVideoBlobUrl(8, 30);
	const cursorSamples = buildSampleCursorSamples(durationMs);
	const isVi = locale === "vi";

	return {
		id: `sample-${Date.now()}`,
		title: isVi ? "SLScreen v2.1 - Demo Studio" : "SLScreen v2.1 - Studio Demo",
		createdAt: new Date().toISOString(),
		videoPath,
		webcamPath: null,
		cursorPath: null,
		durationMs,
		width: 1280,
		height: 720,
		trimStartMs: 0,
		trimEndMs: durationMs,
		appearance: {
			...DEFAULT_APPEARANCE,
			cursorTrail: true,
			spotlightIntensity: 0.28,
			keystrokeHud: true,
			keystrokePosition: "bottom-left",
		},
		zoomRegions: [
			{
				id: "sample-zoom-1",
				startMs: 1400,
				endMs: 3600,
				zoom: 1.75,
				focusX: 0.72,
				focusY: 0.34,
			},
			{
				id: "sample-zoom-2",
				startMs: 4100,
				endMs: 6200,
				zoom: 1.85,
				focusX: 0.58,
				focusY: 0.76,
			},
		],
		speedRegions: [],
		captions: [
			{
				id: "sample-cap-1",
				startMs: 400,
				endMs: 3600,
				text: isVi
					? "Auto-Zoom 120Hz + Đèn chiếu Spotlight & Vệt sáng con trỏ"
					: "120Hz Auto-Zoom + Spotlight Focus & Cursor Comet Trail",
			},
			{
				id: "sample-cap-2",
				startMs: 3900,
				endMs: 7600,
				text: isVi
					? "Làm mờ thông tin nhạy cảm theo vùng Zoom & Public link 1 click"
					: "Zoom-Locked Privacy Blur & 1-Click Instant Public Link",
			},
		],
		cursorSamples,
		keystrokes: [
			{
				id: "sample-key-1",
				startMs: 800,
				endMs: 2600,
				keys: "Ctrl + Shift + B",
			},
			{
				id: "sample-key-2",
				startMs: 3100,
				endMs: 5000,
				keys: "Win + V",
			},
			{
				id: "sample-key-3",
				startMs: 5300,
				endMs: 7400,
				keys: "Ctrl + Enter",
			},
		],
		overlays: [
			{
				id: "sample-blur-1",
				kind: "blur",
				startMs: 0,
				endMs: 8000,
				x: 0.22,
				y: 0.47,
				w: 0.43,
				h: 0.11,
				label: isVi ? "Ẩn API Key" : "Secret Masked",
			},
			{
				id: "sample-callout-1",
				kind: "callout",
				startMs: 1200,
				endMs: 4600,
				x: 0.695,
				y: 0.11,
				w: 0.285,
				h: 0.17,
				label: isVi ? "Chỉ 2.44 MB (Rust)" : "Only 2.44 MB (Rust)",
			},
		],
		chapters: [
			{
				id: "sample-ch-1",
				tMs: 0,
				title: isVi ? "Tổng quan không gian làm việc" : "Workspace Overview",
			},
			{
				id: "sample-ch-2",
				tMs: 1400,
				title: isVi ? "So sánh hiệu năng Rust + Tauri v2" : "Rust + Tauri v2 Benchmark",
			},
			{
				id: "sample-ch-3",
				tMs: 4100,
				title: isVi ? "Đóng gói & Public link tức thì" : "Build & Instant Public Link",
			},
		],
	};
}
