import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { CursorSample, StudioProject } from "../types";
import { DEFAULT_APPEARANCE } from "./presets";

function drawWorkspaceFrame(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	progress: number,
): void {
	const bg = ctx.createLinearGradient(0, 0, w, h);
	bg.addColorStop(0, "#07131e");
	bg.addColorStop(1, "#0d2236");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, w, h);

	// Left Rem Aqua rail (SLClean v0.71 style)
	const railW = 286;
	ctx.fillStyle = "#0a1928";
	ctx.fillRect(0, 0, railW, h);
	ctx.fillStyle = "#19364d";
	ctx.fillRect(railW - 1, 0, 1, h);

	ctx.fillStyle = "#e6f6ff";
	ctx.font = "700 22px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("SLClean", 28, 46);
	ctx.fillStyle = "#38bdf8";
	ctx.font = "600 12px monospace";
	ctx.fillText("v0.71.0", 122, 46);
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("Rust + Tauri 2 Disk & AI Cleaner", 28, 70);

	// Drives card
	ctx.fillStyle = "#102436";
	ctx.beginPath();
	ctx.roundRect(22, 96, railW - 44, 118, 12);
	ctx.fill();
	ctx.fillStyle = "#cde8f4";
	ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("C: Windows   5.5 GB free", 36, 126);
	ctx.fillStyle = "#19354a";
	ctx.beginPath();
	ctx.roundRect(36, 136, railW - 72, 8, 4);
	ctx.fill();
	ctx.fillStyle = "#f43f5e";
	ctx.beginPath();
	ctx.roundRect(36, 136, (railW - 72) * 0.91, 8, 4);
	ctx.fill();

	ctx.fillStyle = "#cde8f4";
	ctx.fillText("D: Data      2.1 GB free", 36, 174);
	ctx.fillStyle = "#19354a";
	ctx.beginPath();
	ctx.roundRect(36, 184, railW - 72, 8, 4);
	ctx.fill();
	ctx.fillStyle = "#38bdf8";
	ctx.beginPath();
	ctx.roundRect(36, 184, (railW - 72) * (0.86 - progress * 0.14), 8, 4);
	ctx.fill();

	// RAM meter card
	ctx.fillStyle = "#102436";
	ctx.beginPath();
	ctx.roundRect(22, 232, railW - 44, 96, 12);
	ctx.fill();
	const ramFreed = progress > 0.55;
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("RAM OPTIMIZER", 36, 258);
	ctx.fillStyle = ramFreed ? "#34d399" : "#38bdf8";
	ctx.font = "700 20px monospace";
	ctx.fillText(ramFreed ? "55.6%" : "67.5%", 180, 260);
	ctx.fillStyle = "#cde8f4";
	ctx.font = "500 13px monospace";
	ctx.fillText(ramFreed ? "8.9 / 16.0 GB (-1.9 GB)" : "10.8 / 16.0 GB", 36, 304);

	// Selected tally card
	ctx.fillStyle = "#102436";
	ctx.beginPath();
	ctx.roundRect(22, 346, railW - 44, 114, 12);
	ctx.fill();
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("SELECTED TO CLEAN", 36, 374);
	ctx.fillStyle = "#22d3ee";
	ctx.font = "700 32px monospace";
	ctx.fillText(progress > 0.25 ? "14.98 GB" : "3.08 GB", 36, 418);
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("Zero auto-delete - 100% local", 36, 444);

	// Main board header
	const mainX = railW + 34;
	const mainW = w - mainX - 34;
	const tabs = ["Clean", "Apps", "Leftovers", "Large Files", "Optimize", "AI Sessions"];
	tabs.forEach((tab, idx) => {
		const tx = mainX + idx * 124;
		const active = idx === 0;
		ctx.fillStyle = active ? "#06b6d4" : "#11273b";
		ctx.beginPath();
		ctx.roundRect(tx, 26, 114, 34, 17);
		ctx.fill();
		ctx.fillStyle = active ? "#041c28" : "#cde8f4";
		ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
		ctx.fillText(tab, tx + 22, 48);
	});

	// Hero reclaimable counter
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("RECLAIMABLE SPACE FOUND", mainX, 102);
	ctx.fillStyle = "#ffffff";
	ctx.font = "700 42px monospace";
	ctx.fillText("26.5 GB", mainX, 148);

	// Highlighted KPI badge on right
	ctx.fillStyle = "#102436";
	ctx.beginPath();
	ctx.roundRect(mainX + mainW - 310, 82, 310, 82, 12);
	ctx.fill();
	ctx.strokeStyle = "#1d425e";
	ctx.lineWidth = 1;
	ctx.stroke();
	ctx.fillStyle = "#38bdf8";
	ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("AI SESSIONS & BUILD ARTIFACTS", mainX + mainW - 290, 110);
	ctx.fillStyle = "#e6f6ff";
	ctx.font = "700 22px monospace";
	ctx.fillText("11.9 GB rebuildable", mainX + mainW - 290, 144);

	// Clean ledger rows
	const rows = [
		{
			name: "src-tauri / target",
			tag: "REBUILDABLE",
			path: "D:\\Project\\SLClean\\src-tauri\\target",
			size: "7.00 GB",
		},
		{
			name: "Windows Update - Download",
			tag: "SAFE",
			path: "C:\\Windows\\SoftwareDistribution\\Download",
			size: "6.51 GB",
		},
		{
			name: "Codex CLI - Sessions",
			tag: "REVIEW",
			path: "C:\\Users\\Dev\\.codex\\sessions",
			size: "3.08 GB",
		},
		{
			name: "Claude Code - Transcripts",
			tag: "REVIEW",
			path: "C:\\Users\\Dev\\.claude\\projects",
			size: "1.20 GB",
		},
		{
			name: "Local API Auth Token Path",
			tag: "PRIVATE",
			path: "AUTH_TOKEN=ghp_9X72kLmN4pQrStUvWxYz",
			size: "42 KB",
		},
	];
	rows.forEach((row, idx) => {
		const ry = 194 + idx * 96;
		ctx.fillStyle = "#0e2133";
		ctx.beginPath();
		ctx.roundRect(mainX, ry, mainW, 82, 12);
		ctx.fill();
		ctx.strokeStyle = "#1b3a52";
		ctx.stroke();

		ctx.fillStyle = "#e6f6ff";
		ctx.font = "700 16px 'Segoe UI', system-ui, sans-serif";
		ctx.fillText(row.name, mainX + 24, ry + 32);

		ctx.fillStyle = "#7fa5ba";
		ctx.font = "500 13px monospace";
		ctx.fillText(row.path, mainX + 24, ry + 60);

		ctx.fillStyle = "#38bdf8";
		ctx.font = "700 18px monospace";
		ctx.fillText(row.size, mainX + mainW - 110, ry + 48);
	});
}

function buildSampleCursorSamples(durationMs: number): CursorSample[] {
	const samples: CursorSample[] = [];
	const stepMs = 40;
	for (let t = 0; t <= durationMs; t += stepMs) {
		const p = t / durationMs;
		let nx = 0.25;
		let ny = 0.24;
		let clicked = false;

		if (p < 0.26) {
			const k = p / 0.26;
			nx = 0.28 + k * 0.44;
			ny = 0.24 - k * 0.06;
			if (Math.abs(p - 0.24) < 0.015) clicked = true;
		} else if (p < 0.56) {
			const k = (p - 0.26) / 0.3;
			nx = 0.72 - k * 0.56;
			ny = 0.18 + k * 0.28;
			if (Math.abs(p - 0.54) < 0.015) clicked = true;
		} else if (p < 0.74) {
			const k = (p - 0.56) / 0.18;
			nx = 0.16 + k * 0.4;
			ny = 0.46 + k * 0.12;
		} else {
			nx = 0.56;
			ny = 0.58;
		}

		samples.push({
			tMs: t,
			x: Math.round(nx * 1440),
			y: Math.round(ny * 900),
			normX: nx,
			normY: ny,
			clicked,
		});
	}
	return samples;
}

async function renderSampleVideoBlobUrl(durationSec = 8, fps = 30): Promise<string> {
	const width = 1440;
	const height = 900;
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
				bitrate: 5_000_000,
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
				bitrate: 5_000_000,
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
			// Fall through to canvas fallback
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
		title: isVi ? "SLClean v0.71 - Demo Studio" : "SLClean v0.71 - Studio Demo",
		createdAt: new Date().toISOString(),
		videoPath,
		webcamPath: null,
		cursorPath: null,
		durationMs,
		width: 1440,
		height: 900,
		trimStartMs: 0,
		trimEndMs: durationMs,
		appearance: {
			...DEFAULT_APPEARANCE,
			cursorTrail: true,
			spotlightIntensity: 0.2,
			keystrokeHud: true,
			keystrokePosition: "bottom-left",
			cameraSpring: "gentle",
		},
		zoomRegions: [
			{
				id: "sample-zoom-1",
				startMs: 1200,
				endMs: 3800,
				zoom: 1.8,
				focusX: 0.62,
				focusY: 0.28,
				followCursor: true,
			},
			{
				id: "sample-zoom-2",
				startMs: 3800,
				endMs: 6400,
				zoom: 1.8,
				focusX: 0.22,
				focusY: 0.44,
				followCursor: true,
			},
		],
		speedRegions: [],
		captions: [
			{
				id: "sample-cap-1",
				startMs: 400,
				endMs: 3600,
				text: isVi
					? "Bước 1/2: Auto-Zoom bám chuột 120Hz + Vector Cursor & Spotlight"
					: "Step 1/2: 120Hz Cursor-Follow Zoom + Vector Cursor & Spotlight",
			},
			{
				id: "sample-cap-2",
				startMs: 3900,
				endMs: 7600,
				text: isVi
					? "Bước 2/2: Làm mờ thông tin nhạy cảm bám Zoom & Public link 1 click"
					: "Step 2/2: Zoom-Locked Privacy Blur & 1-Click Instant Public Link",
			},
		],
		cursorSamples,
		keystrokes: [
			{
				id: "sample-key-1",
				startMs: 900,
				endMs: 2800,
				keys: "Ctrl + K",
			},
			{
				id: "sample-key-2",
				startMs: 4200,
				endMs: 6300,
				keys: "F5",
			},
		],
		overlays: [
			{
				id: "sample-blur-1",
				kind: "blur",
				startMs: 0,
				endMs: 8000,
				x: 0.23,
				y: 0.69,
				w: 0.44,
				h: 0.06,
				label: isVi ? "Ẩn Token Nhạy Cảm" : "Token Masked",
			},
			{
				id: "sample-callout-1",
				kind: "callout",
				startMs: 1000,
				endMs: 4200,
				x: 0.75,
				y: 0.09,
				w: 0.22,
				h: 0.1,
				label: isVi ? "Giải phóng 26.5 GB" : "Reclaim 26.5 GB",
			},
		],
		chapters: [
			{
				id: "sample-ch-1",
				tMs: 0,
				title: isVi ? "Quét 26.5 GB rác AI & Build Artifact" : "Scan 26.5 GB AI & Build Caches",
			},
			{
				id: "sample-ch-2",
				tMs: 4000,
				title: isVi ? "Giải phóng 1.9 GB RAM tức thì" : "Free 1.9 GB RAM Instantly",
			},
		],
	};
}
