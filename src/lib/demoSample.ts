import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { CursorSample, StudioProject } from "../types";
import { DEFAULT_APPEARANCE } from "./presets";
import {
	createSampleVideoPath,
	ensureMediaServerReady,
	exportAbort,
	exportBegin,
	exportChunk,
	exportFinish,
	isTauriRuntime,
	saveProject,
} from "./tauriBridge";

const SAMPLE_W = 1440;
const SAMPLE_H = 900;
const SAMPLE_DURATION_MS = 9000;
const SAMPLE_FPS = 30;

// Shared pixel layout constants so drawn UI, cursor clicks, zooms, and overlays stay 100% aligned.
const RAIL_W = 296;
const MAIN_X = RAIL_W + 34;
const MAIN_W = SAMPLE_W - MAIN_X - 34;

const BTN_SELECT_SAFE = { x: MAIN_X + MAIN_W - 244, y: 108, w: 224, h: 42 };
const BTN_FREE_RAM = { x: 36, y: 296, w: RAIL_W - 72, h: 34 };
const ROW_START_Y = 204;
const ROW_STEP_Y = 104;
const TOKEN_ROW_Y = ROW_START_Y + 4 * ROW_STEP_Y;

const CLICK_SELECT_MS = 1500;
const CLICK_RAM_MS = 5000;

function easeInOut(t: number): number {
	const c = Math.max(0, Math.min(1, t));
	return c < 0.5 ? 2 * c * c : 1 - (-2 * c + 2) ** 2 / 2;
}

function uint8ToBase64(bytes: Uint8Array): string {
	let binary = "";
	const step = 0x8000;
	for (let i = 0; i < bytes.length; i += step) {
		binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + step, bytes.length)));
	}
	return btoa(binary);
}

function drawWorkspaceFrame(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	timeMs: number,
): void {
	const safeSelected = timeMs >= CLICK_SELECT_MS;
	const ramFreed = timeMs >= CLICK_RAM_MS;
	const selectAnim = safeSelected ? easeInOut((timeMs - CLICK_SELECT_MS) / 420) : 0;
	const ramAnim = ramFreed ? easeInOut((timeMs - CLICK_RAM_MS) / 480) : 0;

	const bg = ctx.createLinearGradient(0, 0, w, h);
	bg.addColorStop(0, "#07131e");
	bg.addColorStop(1, "#0d2236");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, w, h);

	// Left rail
	ctx.fillStyle = "#0a1928";
	ctx.fillRect(0, 0, RAIL_W, h);
	ctx.fillStyle = "#19364d";
	ctx.fillRect(RAIL_W - 1, 0, 1, h);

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
	ctx.roundRect(22, 96, RAIL_W - 44, 114, 12);
	ctx.fill();
	ctx.fillStyle = "#cde8f4";
	ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("C: Windows   5.5 GB free", 36, 124);
	ctx.fillStyle = "#19354a";
	ctx.beginPath();
	ctx.roundRect(36, 134, RAIL_W - 72, 8, 4);
	ctx.fill();
	ctx.fillStyle = "#f43f5e";
	ctx.beginPath();
	ctx.roundRect(36, 134, (RAIL_W - 72) * 0.9, 8, 4);
	ctx.fill();

	ctx.fillStyle = "#cde8f4";
	ctx.fillText("D: Data      18.4 GB free", 36, 170);
	ctx.fillStyle = "#19354a";
	ctx.beginPath();
	ctx.roundRect(36, 180, RAIL_W - 72, 8, 4);
	ctx.fill();
	ctx.fillStyle = "#38bdf8";
	ctx.beginPath();
	ctx.roundRect(36, 180, (RAIL_W - 72) * (0.78 - selectAnim * 0.12), 8, 4);
	ctx.fill();

	// RAM Optimizer card with interactive button at BTN_FREE_RAM
	ctx.fillStyle = "#102436";
	ctx.beginPath();
	ctx.roundRect(22, 224, RAIL_W - 44, 122, 12);
	ctx.fill();
	ctx.strokeStyle = ramFreed ? "#34d399" : "#1d425e";
	ctx.lineWidth = ramFreed ? 1.5 : 1;
	ctx.stroke();

	ctx.fillStyle = "#7fa5ba";
	ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("RAM OPTIMIZER", 36, 248);
	const ramPct = (67.5 - ramAnim * 11.9).toFixed(1);
	const ramGb = (10.8 - ramAnim * 1.9).toFixed(1);
	ctx.fillStyle = ramFreed ? "#34d399" : "#38bdf8";
	ctx.font = "700 20px monospace";
	ctx.fillText(`${ramPct}%`, 188, 250);
	ctx.fillStyle = "#cde8f4";
	ctx.font = "500 13px monospace";
	ctx.fillText(ramFreed ? `${ramGb} / 16.0 GB (-1.9 GB)` : `${ramGb} / 16.0 GB`, 36, 280);

	ctx.fillStyle = ramFreed ? "#10b981" : "#0891b2";
	ctx.beginPath();
	ctx.roundRect(BTN_FREE_RAM.x, BTN_FREE_RAM.y, BTN_FREE_RAM.w, BTN_FREE_RAM.h, 8);
	ctx.fill();
	ctx.fillStyle = "#ffffff";
	ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText(
		ramFreed ? "RAM Freed (-1.9 GB)" : "Free RAM Now",
		BTN_FREE_RAM.x + BTN_FREE_RAM.w / 2,
		BTN_FREE_RAM.y + BTN_FREE_RAM.h / 2,
	);
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";

	// Selected tally card
	ctx.fillStyle = "#102436";
	ctx.beginPath();
	ctx.roundRect(22, 362, RAIL_W - 44, 114, 12);
	ctx.fill();
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("SELECTED TO CLEAN", 36, 390);
	ctx.fillStyle = "#22d3ee";
	ctx.font = "700 32px monospace";
	const selectedGb = (3.08 + selectAnim * 13.51).toFixed(2);
	ctx.fillText(`${selectedGb} GB`, 36, 434);
	ctx.fillStyle = "#7fa5ba";
	ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
	ctx.fillText("Zero auto-delete - 100% local", 36, 460);

	// Top tabs
	const tabs = ["Clean", "Apps", "Leftovers", "Large Files", "Optimize", "AI Sessions"];
	tabs.forEach((tab, idx) => {
		const tx = MAIN_X + idx * 124;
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
	ctx.fillText("RECLAIMABLE SPACE FOUND", MAIN_X, 102);
	ctx.fillStyle = "#ffffff";
	ctx.font = "700 42px monospace";
	ctx.fillText("26.5 GB", MAIN_X, 150);

	// Action button at BTN_SELECT_SAFE
	ctx.fillStyle = safeSelected ? "#10b981" : "#06b6d4";
	ctx.beginPath();
	ctx.roundRect(BTN_SELECT_SAFE.x, BTN_SELECT_SAFE.y, BTN_SELECT_SAFE.w, BTN_SELECT_SAFE.h, 10);
	ctx.fill();
	ctx.fillStyle = "#041c28";
	ctx.font = "700 14px 'Segoe UI', system-ui, sans-serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText(
		safeSelected ? "Safe Items Selected" : "Select Safe Cache",
		BTN_SELECT_SAFE.x + BTN_SELECT_SAFE.w / 2,
		BTN_SELECT_SAFE.y + BTN_SELECT_SAFE.h / 2,
	);
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";

	// Clean ledger rows
	const rows = [
		{
			name: "src-tauri / target",
			tag: "REBUILDABLE",
			path: "D:\\Project\\SLClean\\src-tauri\\target",
			size: "7.00 GB",
			checked: safeSelected,
		},
		{
			name: "Windows Update - Download",
			tag: "SAFE",
			path: "C:\\Windows\\SoftwareDistribution\\Download",
			size: "6.51 GB",
			checked: safeSelected,
		},
		{
			name: "Codex CLI - Sessions",
			tag: "REVIEW",
			path: "C:\\Users\\Dev\\.codex\\sessions",
			size: "3.08 GB",
			checked: true,
		},
		{
			name: "Claude Code - Transcripts",
			tag: "REVIEW",
			path: "C:\\Users\\Dev\\.claude\\projects",
			size: "1.20 GB",
			checked: false,
		},
		{
			name: "Local API Auth Token Path",
			tag: "PRIVATE",
			path: "AUTH_TOKEN=ghp_9X72kLmN4pQrStUvWxYz",
			size: "42 KB",
			checked: false,
		},
	];
	rows.forEach((row, idx) => {
		const ry = ROW_START_Y + idx * ROW_STEP_Y;
		ctx.fillStyle = row.checked ? "#112b40" : "#0e2133";
		ctx.beginPath();
		ctx.roundRect(MAIN_X, ry, MAIN_W, 88, 12);
		ctx.fill();
		ctx.strokeStyle = row.checked ? "#22d3ee" : "#1b3a52";
		ctx.lineWidth = row.checked ? 1.5 : 1;
		ctx.stroke();

		// Checkbox indicator
		ctx.fillStyle = row.checked ? "#22d3ee" : "#173248";
		ctx.beginPath();
		ctx.roundRect(MAIN_X + 20, ry + 32, 22, 22, 6);
		ctx.fill();
		if (row.checked) {
			ctx.strokeStyle = "#041c28";
			ctx.lineWidth = 2.6;
			ctx.beginPath();
			ctx.moveTo(MAIN_X + 25, ry + 43);
			ctx.lineTo(MAIN_X + 29, ry + 48);
			ctx.lineTo(MAIN_X + 37, ry + 38);
			ctx.stroke();
		}

		ctx.fillStyle = "#e6f6ff";
		ctx.font = "700 16px 'Segoe UI', system-ui, sans-serif";
		ctx.fillText(row.name, MAIN_X + 56, ry + 34);

		ctx.fillStyle = "#7fa5ba";
		ctx.font = "500 13px monospace";
		ctx.fillText(row.path, MAIN_X + 56, ry + 64);

		ctx.fillStyle = "#38bdf8";
		ctx.font = "700 18px monospace";
		ctx.fillText(row.size, MAIN_X + MAIN_W - 114, ry + 50);
	});
}

function buildSampleCursorSamples(): CursorSample[] {
	const samples: CursorSample[] = [];
	const stepMs = 20;

	const startPt = { x: 0.45, y: 0.48 };
	const btnSelectPt = {
		x: (BTN_SELECT_SAFE.x + BTN_SELECT_SAFE.w / 2) / SAMPLE_W,
		y: (BTN_SELECT_SAFE.y + BTN_SELECT_SAFE.h / 2) / SAMPLE_H,
	};
	const btnRamPt = {
		x: (BTN_FREE_RAM.x + BTN_FREE_RAM.w / 2) / SAMPLE_W,
		y: (BTN_FREE_RAM.y + BTN_FREE_RAM.h / 2) / SAMPLE_H,
	};
	const finishPt = { x: 0.48, y: 0.42 };

	for (let t = 0; t <= SAMPLE_DURATION_MS; t += stepMs) {
		let nx = startPt.x;
		let ny = startPt.y;
		let clicked = false;

		if (t < 1300) {
			const k = easeInOut(t / 1300);
			nx = startPt.x + (btnSelectPt.x - startPt.x) * k;
			ny = startPt.y + (btnSelectPt.y - startPt.y) * k;
		} else if (t < 3600) {
			nx = btnSelectPt.x;
			ny = btnSelectPt.y;
			if (t >= CLICK_SELECT_MS && t <= CLICK_SELECT_MS + 90) clicked = true;
		} else if (t < 4800) {
			const k = easeInOut((t - 3600) / 1200);
			nx = btnSelectPt.x + (btnRamPt.x - btnSelectPt.x) * k;
			ny = btnSelectPt.y + (btnRamPt.y - btnSelectPt.y) * k;
		} else if (t < 7400) {
			nx = btnRamPt.x;
			ny = btnRamPt.y;
			if (t >= CLICK_RAM_MS && t <= CLICK_RAM_MS + 90) clicked = true;
		} else {
			const k = easeInOut((t - 7400) / 1600);
			nx = btnRamPt.x + (finishPt.x - btnRamPt.x) * k;
			ny = btnRamPt.y + (finishPt.y - btnRamPt.y) * k;
		}

		samples.push({
			tMs: t,
			x: Math.round(nx * SAMPLE_W),
			y: Math.round(ny * SAMPLE_H),
			normX: nx,
			normY: ny,
			clicked,
		});
	}
	return samples;
}

async function encodeSampleMp4Bytes(): Promise<Uint8Array | null> {
	const canvas = document.createElement("canvas");
	canvas.width = SAMPLE_W;
	canvas.height = SAMPLE_H;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	const totalFrames = Math.round((SAMPLE_DURATION_MS / 1000) * SAMPLE_FPS);
	if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
		return null;
	}

	const target = new ArrayBufferTarget();
	const muxer = new Muxer({
		target,
		video: { codec: "avc", width: SAMPLE_W, height: SAMPLE_H },
		fastStart: "in-memory",
	});

	let codec = "avc1.640028";
	const support = await VideoEncoder.isConfigSupported({
		codec,
		width: SAMPLE_W,
		height: SAMPLE_H,
		bitrate: 5_000_000,
		framerate: SAMPLE_FPS,
	}).catch(() => ({ supported: false }));
	if (!support.supported) codec = "avc1.42001f";

	const encoder = new VideoEncoder({
		output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
		error: () => {},
	});
	encoder.configure({
		codec,
		width: SAMPLE_W,
		height: SAMPLE_H,
		bitrate: 5_000_000,
		framerate: SAMPLE_FPS,
	});

	const frameUs = Math.round(1_000_000 / SAMPLE_FPS);
	for (let i = 0; i < totalFrames; i++) {
		const timeMs = (i / SAMPLE_FPS) * 1000;
		drawWorkspaceFrame(ctx, SAMPLE_W, SAMPLE_H, timeMs);
		const frame = new VideoFrame(canvas, {
			timestamp: i * frameUs,
			duration: frameUs,
		});
		encoder.encode(frame, { keyFrame: i % (SAMPLE_FPS * 2) === 0 });
		frame.close();
		while (encoder.encodeQueueSize > 8) {
			await new Promise((r) => setTimeout(r, 4));
		}
		if (i % 15 === 14) {
			await new Promise((r) => setTimeout(r, 0));
		}
	}

	await encoder.flush();
	encoder.close();
	muxer.finalize();
	return new Uint8Array(target.buffer);
}

async function persistSampleMp4(bytes: Uint8Array): Promise<string> {
	if (isTauriRuntime()) {
		await ensureMediaServerReady();
		const targetPath = await createSampleVideoPath();
		if (targetPath) {
			const exportId = await exportBegin(targetPath);
			try {
				const CHUNK = 512 * 1024;
				for (let off = 0; off < bytes.length; off += CHUNK) {
					const slice = bytes.subarray(off, Math.min(bytes.length, off + CHUNK));
					await exportChunk(exportId, uint8ToBase64(slice));
				}
				return await exportFinish(exportId);
			} catch (err) {
				await exportAbort(exportId).catch(() => {});
				throw err;
			}
		}
	}
	const copy = new Uint8Array(bytes.byteLength);
	copy.set(bytes);
	return URL.createObjectURL(new Blob([copy], { type: "video/mp4" }));
}

export async function createSampleDemoProject(locale: "vi" | "en"): Promise<StudioProject> {
	const bytes = await encodeSampleMp4Bytes();
	if (!bytes || bytes.length < 1024) {
		throw new Error("WebCodecs encoder unavailable for generating sample video.");
	}
	const videoPath = await persistSampleMp4(bytes);
	const cursorSamples = buildSampleCursorSamples();
	const isVi = locale === "vi";

	const selectFocusX = (BTN_SELECT_SAFE.x + BTN_SELECT_SAFE.w / 2) / SAMPLE_W;
	const selectFocusY = (BTN_SELECT_SAFE.y + BTN_SELECT_SAFE.h / 2) / SAMPLE_H;
	const ramFocusX = (BTN_FREE_RAM.x + BTN_FREE_RAM.w / 2) / SAMPLE_W;
	const ramFocusY = (BTN_FREE_RAM.y + BTN_FREE_RAM.h / 2) / SAMPLE_H;

	const project: StudioProject = {
		id: "sample-slscreen-v25",
		title: isVi ? "SLClean - Bản quay mẫu Studio" : "SLClean - Studio Sample Take",
		createdAt: new Date().toISOString(),
		videoPath,
		webcamPath: null,
		cursorPath: null,
		durationMs: SAMPLE_DURATION_MS,
		width: SAMPLE_W,
		height: SAMPLE_H,
		trimStartMs: 0,
		trimEndMs: SAMPLE_DURATION_MS,
		appearance: {
			...DEFAULT_APPEARANCE,
			cursorTrail: true,
			spotlightIntensity: 0.18,
			keystrokeHud: true,
			keystrokePosition: "bottom-left",
			cameraSpring: "balanced",
		},
		zoomRegions: [
			{
				id: "sample-zoom-1",
				startMs: 1050,
				endMs: 4100,
				zoom: 1.75,
				focusX: selectFocusX,
				focusY: selectFocusY,
				followCursor: true,
			},
			{
				id: "sample-zoom-2",
				startMs: 4100,
				endMs: 7400,
				zoom: 1.8,
				focusX: ramFocusX,
				focusY: ramFocusY,
				followCursor: true,
			},
		],
		speedRegions: [],
		captions: [
			{
				id: "sample-cap-1",
				startMs: 400,
				endMs: 4000,
				text: isVi
					? "Bước 1/2: Auto-Zoom bám chuột 120Hz khi chọn nhóm cache an toàn"
					: "Step 1/2: 120Hz Cursor-Follow Zoom on Safe Cache selection",
			},
			{
				id: "sample-cap-2",
				startMs: 4200,
				endMs: 8400,
				text: isVi
					? "Bước 2/2: Giải phóng 1.9 GB RAM + Che mờ token bảo mật & Ghi chú kéo thả"
					: "Step 2/2: Free 1.9 GB RAM + Zoom-Locked Privacy Blur & Draggable Notes",
			},
		],
		cursorSamples,
		keystrokes: [
			{
				id: "sample-key-1",
				startMs: 1350,
				endMs: 2800,
				keys: "Ctrl + Shift + D",
			},
			{
				id: "sample-key-2",
				startMs: 4900,
				endMs: 6500,
				keys: "F5",
			},
		],
		overlays: [
			{
				id: "sample-blur-1",
				kind: "blur",
				startMs: 0,
				endMs: SAMPLE_DURATION_MS,
				x: (MAIN_X + 48) / SAMPLE_W,
				y: (TOKEN_ROW_Y + 46) / SAMPLE_H,
				w: 410 / SAMPLE_W,
				h: 32 / SAMPLE_H,
				label: isVi ? "Đã ẩn Token" : "Token Masked",
				color: "#22d3ee",
			},
			{
				id: "sample-arrow-1",
				kind: "arrow",
				startMs: 1500,
				endMs: 3900,
				x: (BTN_SELECT_SAFE.x - 130) / SAMPLE_W,
				y: (BTN_SELECT_SAFE.y + 84) / SAMPLE_H,
				w: 118 / SAMPLE_W,
				h: -56 / SAMPLE_H,
				label: isVi ? "Chọn sạch 16.6 GB" : "Select 16.6 GB Safe",
				color: "#facc15",
			},
			{
				id: "sample-note-1",
				kind: "note",
				startMs: 5000,
				endMs: 8200,
				x: (MAIN_X + 20) / SAMPLE_W,
				y: (ROW_START_Y - 12) / SAMPLE_H,
				w: 0.22,
				h: 0.06,
				label: isVi ? "Đã giải phóng 1.9 GB RAM tức thì" : "Freed 1.9 GB RAM instantly",
				color: "#4ade80",
			},
		],
		chapters: [
			{
				id: "sample-ch-1",
				tMs: 0,
				title: isVi ? "Chọn nhóm cache an toàn 16.6 GB" : "Select 16.6 GB Safe Caches",
			},
			{
				id: "sample-ch-2",
				tMs: 4800,
				title: isVi ? "Giải phóng 1.9 GB RAM" : "Free 1.9 GB RAM",
			},
		],
	};

	if (isTauriRuntime() && !videoPath.startsWith("blob:")) {
		return saveProject(project);
	}
	return project;
}
