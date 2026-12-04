import type {
	AspectRatioId,
	CaptionCue,
	ChapterMarker,
	CursorSample,
	KeystrokeEvent,
	OverlayRegion,
	SpeedRegion,
	StudioProject,
	StyleAppearance,
	ZoomRegion,
} from "../types";
import { sampleProjectCamera } from "./cameraSpring";

export interface OutputDimensions {
	width: number;
	height: number;
}

export function resolveOutputDimensions(
	aspectRatio: AspectRatioId,
	targetShortSide = 1080,
): OutputDimensions {
	const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
	switch (aspectRatio) {
		case "9:16":
			return { width: even(targetShortSide), height: even((targetShortSide * 16) / 9) };
		case "1:1":
			return { width: even(targetShortSide), height: even(targetShortSide) };
		case "4:3":
			return { width: even((targetShortSide * 4) / 3), height: even(targetShortSide) };
		default:
			return { width: even((targetShortSide * 16) / 9), height: even(targetShortSide) };
	}
}

function easeInOutCubic(t: number): number {
	const c = Math.max(0, Math.min(1, t));
	return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

function easeOutCubic(t: number): number {
	const c = Math.max(0, Math.min(1, t));
	return 1 - (1 - c) ** 3;
}

export interface ZoomState {
	scale: number;
	focusX: number;
	focusY: number;
	weight: number;
}

export function evaluateZoomAt(regions: readonly ZoomRegion[], timeMs: number): ZoomState {
	if (regions.length === 0) {
		return { scale: 1, focusX: 0.5, focusY: 0.5, weight: 0 };
	}

	const sorted = regions.length <= 1 ? regions : [...regions].sort((a, b) => a.startMs - b.startMs);
	const transitionMs = 360;
	const bridgeGapMs = 500;

	for (let i = 0; i < sorted.length; i++) {
		const r = sorted[i];
		const prev = i > 0 ? sorted[i - 1] : null;
		const next = i + 1 < sorted.length ? sorted[i + 1] : null;
		const hasPrevBridge =
			prev !== null && r.startMs >= prev.endMs && r.startMs - prev.endMs <= bridgeGapMs;
		const hasNextBridge =
			next !== null && next.startMs >= r.endMs && next.startMs - r.endMs <= bridgeGapMs;

		// Smooth camera glide inside short bridge gap between consecutive zoom regions
		if (prev && timeMs > prev.endMs && timeMs < r.startMs && hasPrevBridge) {
			const gap = Math.max(1, r.startMs - prev.endMs);
			const k = easeInOutCubic((timeMs - prev.endMs) / gap);
			return {
				scale: prev.zoom + (r.zoom - prev.zoom) * k,
				focusX: prev.focusX + (r.focusX - prev.focusX) * k,
				focusY: prev.focusY + (r.focusY - prev.focusY) * k,
				weight: 1,
			};
		}

		if (timeMs >= r.startMs && timeMs <= r.endMs) {
			const span = Math.max(1, r.endMs - r.startMs);
			const edge = Math.min(transitionMs, span * 0.35);
			let weight = 1;
			if (!hasPrevBridge && timeMs - r.startMs < edge) {
				weight = easeInOutCubic((timeMs - r.startMs) / edge);
			} else if (!hasNextBridge && r.endMs - timeMs < edge) {
				weight = easeInOutCubic((r.endMs - timeMs) / edge);
			}
			return {
				scale: 1 + (Math.max(1, r.zoom) - 1) * weight,
				focusX: r.focusX,
				focusY: r.focusY,
				weight,
			};
		}
	}

	return { scale: 1, focusX: 0.5, focusY: 0.5, weight: 0 };
}

export function evaluateSpeedAt(regions: readonly SpeedRegion[], timeMs: number): number {
	for (const r of regions) {
		if (timeMs >= r.startMs && timeMs <= r.endMs) {
			return Math.max(0.25, Math.min(4, r.rate));
		}
	}
	return 1;
}

export function evaluateCaptionAt(cues: readonly CaptionCue[], timeMs: number): string | null {
	for (const c of cues) {
		if (timeMs >= c.startMs && timeMs <= c.endMs && c.text.trim()) {
			return c.text.trim();
		}
	}
	return null;
}

export function evaluateKeystrokeAt(
	events: readonly KeystrokeEvent[] | undefined,
	timeMs: number,
): { keys: string; opacity: number } | null {
	if (!events || events.length === 0) return null;
	for (let i = events.length - 1; i >= 0; i--) {
		const ev = events[i];
		if (timeMs >= ev.startMs && timeMs <= ev.endMs && ev.keys.trim()) {
			const span = Math.max(1, ev.endMs - ev.startMs);
			const fade = Math.min(180, span * 0.25);
			let opacity = 1;
			if (timeMs - ev.startMs < fade) {
				opacity = easeOutCubic((timeMs - ev.startMs) / fade);
			} else if (ev.endMs - timeMs < fade) {
				opacity = easeOutCubic((ev.endMs - timeMs) / fade);
			}
			return { keys: ev.keys.trim(), opacity };
		}
	}
	return null;
}

export function evaluateOverlaysAt(
	overlays: readonly OverlayRegion[] | undefined,
	timeMs: number,
): OverlayRegion[] {
	if (!overlays || overlays.length === 0) return [];
	return overlays.filter((o) => timeMs >= o.startMs && timeMs <= o.endMs);
}

export function generateAutoZoomRegions(
	samples: readonly CursorSample[],
	durationMs: number,
): ZoomRegion[] {
	if (samples.length === 0 || durationMs < 500) return [];
	const clicks: CursorSample[] = [];
	let prevClicked = false;
	for (const s of samples) {
		if (s.clicked && !prevClicked) clicks.push(s);
		prevClicked = s.clicked;
	}
	if (clicks.length === 0) return [];

	const leadInMs = 420;
	const holdAfterMs = 2600;
	const mergeGapMs = 2400;
	const nearbyDist = 0.18;
	const defaultZoom = 1.8;

	const regions: ZoomRegion[] = [];
	for (let i = 0; i < clicks.length; i++) {
		const click = clicks[i];
		const startMs = Math.max(0, click.tMs - leadInMs);
		const endMs = Math.min(durationMs, click.tMs + holdAfterMs);
		if (endMs <= startMs + 300) continue;
		const fx = Math.max(0.05, Math.min(0.95, click.normX));
		const fy = Math.max(0.05, Math.min(0.95, click.normY));

		const last = regions[regions.length - 1];
		if (last && startMs <= last.endMs + mergeGapMs) {
			const dist = Math.hypot(fx - last.focusX, fy - last.focusY);
			if (dist <= nearbyDist) {
				last.endMs = Math.max(last.endMs, endMs);
				last.focusX = (last.focusX + fx) * 0.5;
				last.focusY = (last.focusY + fy) * 0.5;
				continue;
			}
			const handoff = Math.min(
				Math.max(0, endMs - 300),
				Math.max(last.startMs + 600, Math.max(0, click.tMs - 180)),
			);
			last.endMs = handoff;
			regions.push({
				id: `zoom-${handoff}-${i}`,
				startMs: handoff,
				endMs,
				zoom: defaultZoom,
				focusX: fx,
				focusY: fy,
				followCursor: true,
			});
			continue;
		}

		regions.push({
			id: `zoom-${startMs}-${i}`,
			startMs,
			endMs,
			zoom: defaultZoom,
			focusX: fx,
			focusY: fy,
			followCursor: true,
		});
	}
	return regions;
}

export function generateSmartPaceRegions(
	samples: readonly CursorSample[],
	zoomRegions: readonly ZoomRegion[],
	durationMs: number,
): SpeedRegion[] {
	if (samples.length < 2 || durationMs < 2500) return [];
	const minIdleMs = 2200;
	const edgePadMs = 250;
	const minEmitMs = 1400;
	const moveThreshold = 0.015;
	const paceRate = 2.2;

	const overlapsZoom = (t: number) =>
		zoomRegions.some((z) => t >= Math.max(0, z.startMs - 150) && t <= z.endMs + 150);

	const out: SpeedRegion[] = [];
	let anchorIdx = 0;
	let idleStart: number | null = null;

	const flush = (start: number, endRaw: number) => {
		const end = Math.min(endRaw, durationMs);
		if (end - start >= minIdleMs) {
			const s = start + edgePadMs;
			const e = end - edgePadMs;
			if (e - s >= minEmitMs) {
				out.push({
					id: `pace-${s}-${e}`,
					startMs: s,
					endMs: e,
					rate: paceRate,
				});
			}
		}
	};

	for (let i = 1; i < samples.length; i++) {
		const prev = samples[anchorIdx];
		const cur = samples[i];
		const dx = cur.normX - prev.normX;
		const dy = cur.normY - prev.normY;
		const moved = Math.hypot(dx, dy) >= moveThreshold;
		const active = cur.clicked || moved || overlapsZoom(cur.tMs);

		if (active) {
			if (idleStart !== null) {
				flush(idleStart, samples[i - 1].tMs);
				idleStart = null;
			}
			anchorIdx = i;
		} else if (idleStart === null && !overlapsZoom(prev.tMs) && !prev.clicked) {
			idleStart = prev.tMs;
		}
	}

	if (idleStart !== null) {
		flush(idleStart, samples[samples.length - 1].tMs);
	}
	return out;
}

export function formatChaptersBlock(chapters: readonly ChapterMarker[] | undefined): string {
	if (!chapters || chapters.length === 0) return "";
	return [...chapters]
		.filter((c) => c.title.trim().length > 0)
		.sort((a, b) => a.tMs - b.tMs)
		.map((c) => {
			const totalSec = Math.max(0, Math.floor(c.tMs / 1000));
			const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
			const secs = String(totalSec % 60).padStart(2, "0");
			return `${mins}:${secs} ${c.title.trim()}`;
		})
		.join("\n");
}

export function sampleCursorAt(
	samples: readonly CursorSample[],
	timeMs: number,
): { normX: number; normY: number; clicked: boolean } | null {
	if (samples.length === 0) return null;
	let lo = 0;
	let hi = samples.length - 1;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (samples[mid].tMs < timeMs) lo = mid + 1;
		else hi = mid;
	}
	const s = samples[lo];
	if (lo === 0) return { normX: s.normX, normY: s.normY, clicked: s.clicked };
	const prev = samples[lo - 1];
	const dt = Math.max(1, s.tMs - prev.tMs);
	const alpha = Math.max(0, Math.min(1, (timeMs - prev.tMs) / dt));
	return {
		normX: prev.normX + (s.normX - prev.normX) * alpha,
		normY: prev.normY + (s.normY - prev.normY) * alpha,
		clicked: prev.clicked || (s.clicked && s.tMs - timeMs <= 16),
	};
}

export function sampleSmoothedCursorAt(
	samples: readonly CursorSample[],
	timeMs: number,
	windowMs = 520,
): { normX: number; normY: number } | null {
	if (samples.length === 0) return null;
	const taps = 9;
	const start = Math.max(0, timeMs - windowMs);
	const end = timeMs + 120;
	const span = Math.max(1, end - start);
	let sumW = 0;
	let sumX = 0;
	let sumY = 0;
	for (let i = 0; i < taps; i++) {
		const t = start + (span * i) / (taps - 1);
		const s = sampleCursorAt(samples, t);
		if (!s) continue;
		const dist = Math.abs(t - timeMs) / (windowMs + 140);
		const w = Math.max(0.12, 1 - dist);
		sumW += w;
		sumX += s.normX * w;
		sumY += s.normY * w;
	}
	if (sumW <= 0) return null;
	return { normX: sumX / sumW, normY: sumY / sumW };
}

function findRecentClickRipple(
	samples: readonly CursorSample[],
	timeMs: number,
	rippleWindowMs = 380,
): { normX: number; normY: number; progress: number } | null {
	if (samples.length === 0) return null;
	for (let i = samples.length - 1; i >= 0; i--) {
		const s = samples[i];
		if (s.tMs > timeMs) continue;
		const age = timeMs - s.tMs;
		if (age > rippleWindowMs) break;
		const prevClicked = i > 0 ? samples[i - 1].clicked : false;
		if (s.clicked && !prevClicked) {
			return { normX: s.normX, normY: s.normY, progress: age / rippleWindowMs };
		}
	}
	return null;
}

function fillWallpaper(
	ctx: CanvasRenderingContext2D,
	wallpaper: string,
	width: number,
	height: number,
): void {
	const gradMatch = wallpaper.match(
		/linear-gradient\([^,]+,\s*(#[0-9a-fA-F]{3,8}),\s*(#[0-9a-fA-F]{3,8})\)/,
	);
	if (gradMatch) {
		const g = ctx.createLinearGradient(0, 0, width, height);
		g.addColorStop(0, gradMatch[1]);
		g.addColorStop(1, gradMatch[2]);
		ctx.fillStyle = g;
	} else {
		ctx.fillStyle = wallpaper || "#07131c";
	}
	ctx.fillRect(0, 0, width, height);
}

function roundedRectPath(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
): void {
	const radius = Math.min(r, w / 2, h / 2);
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.arcTo(x + w, y, x + w, y + h, radius);
	ctx.arcTo(x + w, y + h, x, y + h, radius);
	ctx.arcTo(x, y + h, x, y, radius);
	ctx.arcTo(x, y, x + w, y, radius);
	ctx.closePath();
}

function drawPrivacyBlurBox(
	ctx: CanvasRenderingContext2D,
	rx: number,
	ry: number,
	rw: number,
	rh: number,
	label: string,
	scaleFactor: number,
): void {
	ctx.save();
	roundedRectPath(ctx, rx, ry, rw, rh, Math.round(9 * scaleFactor));
	ctx.fillStyle = "rgba(10, 24, 36, 0.97)";
	ctx.fill();
	ctx.clip();

	// Subtle frosted tile pattern so obscured credentials are completely unreadable
	const block = Math.max(10, Math.round(14 * scaleFactor));
	const cols = Math.ceil(rw / block);
	const rows = Math.ceil(rh / block);
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			if ((r + c) % 2 === 0) {
				ctx.fillStyle = "rgba(56, 189, 248, 0.06)";
				ctx.fillRect(rx + c * block, ry + r * block, block, block);
			}
		}
	}
	ctx.restore();

	ctx.save();
	roundedRectPath(ctx, rx, ry, rw, rh, Math.round(9 * scaleFactor));
	ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
	ctx.lineWidth = Math.max(1.4, 1.6 * scaleFactor);
	ctx.stroke();

	if (label.trim()) {
		const fontSize = Math.max(10, Math.round(11.5 * scaleFactor));
		ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
		const textW = ctx.measureText(label.trim()).width;
		const pillW = Math.min(rw - 12, textW + Math.round(18 * scaleFactor));
		const pillH = Math.min(rh - 6, Math.round(22 * scaleFactor));
		const px = rx + (rw - pillW) / 2;
		const py = ry + (rh - pillH) / 2;
		roundedRectPath(ctx, px, py, pillW, pillH, Math.round(99 * scaleFactor));
		ctx.fillStyle = "rgba(15, 39, 58, 0.92)";
		ctx.fill();
		ctx.fillStyle = "#e0f7ff";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(label.trim(), rx + rw / 2, ry + rh / 2 + 0.5, Math.max(20, pillW - 10));
	}
	ctx.restore();
}

function drawCalloutBox(
	ctx: CanvasRenderingContext2D,
	rx: number,
	ry: number,
	rw: number,
	rh: number,
	label: string,
	color: string,
	scaleFactor: number,
): void {
	ctx.save();
	roundedRectPath(ctx, rx, ry, rw, rh, Math.round(10 * scaleFactor));
	ctx.fillStyle = `${color}1f`;
	ctx.fill();
	ctx.strokeStyle = color;
	ctx.lineWidth = Math.max(2, 2.4 * scaleFactor);
	ctx.stroke();

	if (label.trim()) {
		const fontSize = Math.max(11, Math.round(13 * scaleFactor));
		ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
		const textW = ctx.measureText(label.trim()).width;
		const padX = Math.round(11 * scaleFactor);
		const tagH = Math.round(25 * scaleFactor);
		const tagW = textW + padX * 2;
		const tagX = rx;
		const tagY = Math.max(4, ry - tagH - Math.round(6 * scaleFactor));
		roundedRectPath(ctx, tagX, tagY, tagW, tagH, Math.round(7 * scaleFactor));
		ctx.fillStyle = color;
		ctx.fill();
		ctx.fillStyle =
			color === "#ffffff" || color === "#e3eff3" || color === "#8ad8e6" || color === "#4dc0d4"
				? "#07161b"
				: "#ffffff";
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		ctx.fillText(label.trim(), tagX + padX, tagY + tagH / 2 + 0.5);
	}
	ctx.restore();
}

function drawHighlightStrip(
	ctx: CanvasRenderingContext2D,
	rx: number,
	ry: number,
	rw: number,
	rh: number,
	color: string,
	scaleFactor: number,
): void {
	ctx.save();
	ctx.globalAlpha = 0.36;
	roundedRectPath(ctx, rx, ry, rw, rh, Math.round(6 * scaleFactor));
	ctx.fillStyle = color;
	ctx.fill();
	ctx.globalAlpha = 0.72;
	ctx.strokeStyle = color;
	ctx.lineWidth = Math.max(1.2, 1.5 * scaleFactor);
	ctx.stroke();
	ctx.restore();
}

function drawArrowOverlay(
	ctx: CanvasRenderingContext2D,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	label: string,
	color: string,
	scaleFactor: number,
): void {
	const angle = Math.atan2(y2 - y1, x2 - x1);
	const lineW = Math.max(2.6, 3.6 * scaleFactor);
	const headLen = Math.max(12, 15 * scaleFactor);
	ctx.save();
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = lineW;
	ctx.lineCap = "round";
	ctx.shadowColor = "rgba(2, 8, 16, 0.55)";
	ctx.shadowBlur = Math.round(8 * scaleFactor);
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2 - Math.cos(angle) * headLen * 0.65, y2 - Math.sin(angle) * headLen * 0.65);
	ctx.stroke();

	ctx.beginPath();
	ctx.moveTo(x2, y2);
	ctx.lineTo(
		x2 - headLen * Math.cos(angle - Math.PI / 6),
		y2 - headLen * Math.sin(angle - Math.PI / 6),
	);
	ctx.lineTo(
		x2 - headLen * Math.cos(angle + Math.PI / 6),
		y2 - headLen * Math.sin(angle + Math.PI / 6),
	);
	ctx.closePath();
	ctx.fill();

	if (label.trim()) {
		ctx.shadowColor = "transparent";
		const fontSize = Math.max(11, Math.round(12.5 * scaleFactor));
		ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
		const textW = ctx.measureText(label.trim()).width;
		const padX = Math.round(10 * scaleFactor);
		const tagH = Math.round(24 * scaleFactor);
		const tagW = textW + padX * 2;
		const tagX = Math.max(6, x1 - tagW * 0.2);
		const tagY = Math.max(6, y1 - tagH - Math.round(6 * scaleFactor));
		roundedRectPath(ctx, tagX, tagY, tagW, tagH, Math.round(7 * scaleFactor));
		ctx.fillStyle = "rgba(7, 19, 28, 0.92)";
		ctx.fill();
		ctx.strokeStyle = color;
		ctx.lineWidth = Math.max(1.2, 1.5 * scaleFactor);
		ctx.stroke();
		ctx.fillStyle = "#eef8ff";
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		ctx.fillText(label.trim(), tagX + padX, tagY + tagH / 2 + 0.5);
	}
	ctx.restore();
}

function drawNoteCardOverlay(
	ctx: CanvasRenderingContext2D,
	rx: number,
	ry: number,
	rw: number,
	rh: number,
	label: string,
	color: string,
	scaleFactor: number,
): void {
	const text = label.trim() || "Note";
	ctx.save();
	const fontSize = Math.max(12, Math.round(13.5 * scaleFactor));
	ctx.font = `600 ${fontSize}px 'Segoe UI', system-ui, sans-serif`;
	const textW = ctx.measureText(text).width;
	const boxW = Math.max(rw, textW + Math.round(28 * scaleFactor));
	const boxH = Math.max(rh, Math.round(38 * scaleFactor));

	ctx.shadowColor = "rgba(2, 8, 16, 0.55)";
	ctx.shadowBlur = Math.round(14 * scaleFactor);
	roundedRectPath(ctx, rx, ry, boxW, boxH, Math.round(10 * scaleFactor));
	ctx.fillStyle = "rgba(9, 24, 36, 0.94)";
	ctx.fill();
	ctx.shadowColor = "transparent";
	ctx.strokeStyle = color;
	ctx.lineWidth = Math.max(1.6, 2.0 * scaleFactor);
	ctx.stroke();

	roundedRectPath(
		ctx,
		rx,
		ry,
		Math.max(4, Math.round(5 * scaleFactor)),
		boxH,
		Math.round(4 * scaleFactor),
	);
	ctx.fillStyle = color;
	ctx.fill();

	ctx.fillStyle = "#f0f9ff";
	ctx.textAlign = "left";
	ctx.textBaseline = "middle";
	ctx.fillText(
		text,
		rx + Math.round(15 * scaleFactor),
		ry + boxH / 2 + 0.5,
		boxW - Math.round(24 * scaleFactor),
	);
	ctx.restore();
}

function drawStudioPointer(
	ctx: CanvasRenderingContext2D,
	cx: number,
	cy: number,
	clicked: boolean,
	cursorScale: number,
	scaleFactor: number,
): void {
	const s = Math.max(0.6, cursorScale || 1) * scaleFactor * (clicked ? 0.88 : 1.0);
	ctx.save();
	ctx.translate(cx, cy);
	ctx.scale(s, s);

	ctx.shadowColor = "rgba(2, 8, 16, 0.5)";
	ctx.shadowBlur = 7;
	ctx.shadowOffsetX = 1.5;
	ctx.shadowOffsetY = 3;

	ctx.beginPath();
	ctx.moveTo(0, 0);
	ctx.lineTo(0, 21.5);
	ctx.lineTo(5.2, 16.8);
	ctx.lineTo(8.8, 24.4);
	ctx.lineTo(12.2, 22.8);
	ctx.lineTo(8.6, 15.2);
	ctx.lineTo(15.4, 15.2);
	ctx.closePath();

	ctx.fillStyle = "#0f172a";
	ctx.fill();
	ctx.shadowColor = "transparent";
	ctx.lineWidth = 2.0;
	ctx.lineJoin = "round";
	ctx.strokeStyle = "#ffffff";
	ctx.stroke();
	ctx.restore();
}

function drawKeystrokeHud(
	ctx: CanvasRenderingContext2D,
	keysText: string,
	opacity: number,
	position: string,
	canvasWidth: number,
	canvasHeight: number,
	scaleFactor: number,
): void {
	const parts = keysText
		.split("+")
		.map((s) => s.trim())
		.filter(Boolean);
	if (parts.length === 0) return;

	ctx.save();
	ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
	const fontSize = Math.round(15 * scaleFactor);
	ctx.font = `700 ${fontSize}px ui-monospace, Consolas, monospace`;

	const capPadX = Math.round(12 * scaleFactor);
	const capH = Math.round(32 * scaleFactor);
	const gap = Math.round(7 * scaleFactor);
	const widths = parts.map((p) =>
		Math.max(Math.round(30 * scaleFactor), ctx.measureText(p).width + capPadX * 2),
	);
	const totalW =
		widths.reduce((a, b) => a + b, 0) +
		gap * Math.max(0, parts.length - 1) +
		Math.round(20 * scaleFactor);
	const pillH = capH + Math.round(14 * scaleFactor);
	const margin = Math.round(24 * scaleFactor);

	let pillX = margin;
	let pillY = canvasHeight - pillH - margin;
	if (position === "bottom-right") {
		pillX = canvasWidth - totalW - margin;
	} else if (position === "top-center") {
		pillX = Math.round((canvasWidth - totalW) / 2);
		pillY = margin;
	}

	roundedRectPath(ctx, pillX, pillY, totalW, pillH, Math.round(12 * scaleFactor));
	ctx.fillStyle = "rgba(7, 19, 28, 0.9)";
	ctx.fill();
	ctx.strokeStyle = "rgba(34, 211, 238, 0.5)";
	ctx.lineWidth = Math.max(1, 1.4 * scaleFactor);
	ctx.stroke();

	let curX = pillX + Math.round(10 * scaleFactor);
	const capY = pillY + Math.round(7 * scaleFactor);
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";

	for (let i = 0; i < parts.length; i++) {
		const w = widths[i];
		roundedRectPath(ctx, curX, capY, w, capH, Math.round(7 * scaleFactor));
		ctx.fillStyle = "#122b3e";
		ctx.fill();
		ctx.strokeStyle = "rgba(103, 232, 249, 0.5)";
		ctx.lineWidth = Math.max(1, scaleFactor);
		ctx.stroke();

		ctx.fillStyle = "#e6f8ff";
		ctx.fillText(parts[i], curX + w / 2, capY + capH / 2 + 1);
		curX += w + gap;
	}

	ctx.restore();
}

export function computePortraitFollowViewport(
	aspectRatio: AspectRatioId,
	srcW: number,
	srcH: number,
	availW: number,
	availH: number,
): { drawW: number; drawH: number; baseScale: number; isPortraitFollow: boolean } {
	const safeSrcW = Math.max(1, srcW);
	const safeSrcH = Math.max(1, srcH);
	const fitScale = Math.min(availW / safeSrcW, availH / safeSrcH);
	const isPortraitFollow = aspectRatio === "9:16" && safeSrcW > safeSrcH * 1.15;
	if (!isPortraitFollow) {
		return {
			drawW: Math.round(safeSrcW * fitScale),
			drawH: Math.round(safeSrcH * fitScale),
			baseScale: fitScale,
			isPortraitFollow: false,
		};
	}
	const drawW = Math.max(20, availW);
	const drawH = Math.min(availH, Math.round(availW * 0.86));
	const baseScale = Math.max(drawW / safeSrcW, drawH / safeSrcH);
	return { drawW, drawH, baseScale, isPortraitFollow: true };
}

export interface ViewportTransform {
	vidX: number;
	vidY: number;
	drawW: number;
	drawH: number;
	clampedX: number;
	clampedY: number;
	zoomedW: number;
	zoomedH: number;
	scaleFactor: number;
}

export function computeViewportTransform(
	project: StudioProject,
	sourceWidth: number,
	sourceHeight: number,
	canvasWidth: number,
	canvasHeight: number,
	timeMs: number,
): ViewportTransform {
	const appearance = project.appearance;
	const shortSide = Math.min(canvasWidth, canvasHeight);
	const scaleFactor = shortSide / 720;
	const pad = Math.round(appearance.padding * scaleFactor);
	const chromeHeight = appearance.frame === "none" ? 0 : Math.round(30 * scaleFactor);
	const availW = Math.max(20, canvasWidth - pad * 2);
	const availH = Math.max(20, canvasHeight - pad * 2 - chromeHeight);
	const srcW = Math.max(1, sourceWidth);
	const srcH = Math.max(1, sourceHeight);
	const vp = computePortraitFollowViewport(appearance.aspectRatio, srcW, srcH, availW, availH);
	const boxW = vp.drawW;
	const boxH = vp.drawH + chromeHeight;
	const boxX = Math.round((canvasWidth - boxW) / 2);
	const boxY = Math.round((canvasHeight - boxH) / 2);
	const vidX = boxX;
	const vidY = boxY + chromeHeight;
	const cam = sampleProjectCamera(
		project,
		srcW,
		srcH,
		vp.drawW,
		vp.drawH,
		vp.isPortraitFollow,
		timeMs,
	);
	const zoomedW = vp.drawW / cam.viewW;
	const zoomedH = vp.drawH / cam.viewH;
	const clampedX = vidX - cam.viewLeft * zoomedW;
	const clampedY = vidY - cam.viewTop * zoomedH;
	return {
		vidX,
		vidY,
		drawW: vp.drawW,
		drawH: vp.drawH,
		clampedX,
		clampedY,
		zoomedW,
		zoomedH,
		scaleFactor,
	};
}

export function canvasPointToSourceNorm(
	xf: ViewportTransform,
	canvasX: number,
	canvasY: number,
): { normX: number; normY: number } {
	return {
		normX: Math.max(0, Math.min(1, (canvasX - xf.clampedX) / Math.max(1, xf.zoomedW))),
		normY: Math.max(0, Math.min(1, (canvasY - xf.clampedY) / Math.max(1, xf.zoomedH))),
	};
}

export function renderStudioFrame(
	ctx: CanvasRenderingContext2D,
	source: CanvasImageSource | null,
	sourceWidth: number,
	sourceHeight: number,
	project: StudioProject,
	timeMs: number,
	canvasWidth: number,
	canvasHeight: number,
): void {
	const appearance: StyleAppearance = project.appearance;
	ctx.save();
	fillWallpaper(ctx, appearance.wallpaper, canvasWidth, canvasHeight);

	const shortSide = Math.min(canvasWidth, canvasHeight);
	const scaleFactor = shortSide / 720;
	const pad = Math.round(appearance.padding * scaleFactor);
	const chromeHeight = appearance.frame === "none" ? 0 : Math.round(30 * scaleFactor);
	const radius = Math.round(appearance.borderRadius * scaleFactor);

	const availW = Math.max(20, canvasWidth - pad * 2);
	const availH = Math.max(20, canvasHeight - pad * 2 - chromeHeight);
	const srcW = Math.max(1, sourceWidth);
	const srcH = Math.max(1, sourceHeight);

	const vp = computePortraitFollowViewport(appearance.aspectRatio, srcW, srcH, availW, availH);
	const drawW = vp.drawW;
	const drawH = vp.drawH;

	const boxW = drawW;
	const boxH = drawH + chromeHeight;
	const boxX = Math.round((canvasWidth - boxW) / 2);
	const boxY = Math.round((canvasHeight - boxH) / 2);

	// Soft drop shadow behind the recording frame
	if (appearance.shadowIntensity > 0.01) {
		ctx.save();
		ctx.shadowColor = `rgba(3, 12, 22, ${Math.min(0.85, appearance.shadowIntensity * 0.72)})`;
		ctx.shadowBlur = Math.round(44 * scaleFactor * appearance.shadowIntensity);
		ctx.shadowOffsetY = Math.round(16 * scaleFactor * appearance.shadowIntensity);
		roundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
		ctx.fillStyle = "#08121b";
		ctx.fill();
		ctx.restore();
	}

	ctx.save();
	roundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
	ctx.clip();

	// Optional window chrome bar
	if (chromeHeight > 0) {
		const isLight = appearance.frame === "macos-light";
		ctx.fillStyle = isLight ? "#f1f5f9" : "#0e1d2a";
		ctx.fillRect(boxX, boxY, boxW, chromeHeight);
		if (appearance.frame === "win11-dark") {
			ctx.fillStyle = "rgba(226, 243, 250, 0.75)";
			ctx.font = `600 ${Math.round(12 * scaleFactor)}px system-ui, sans-serif`;
			ctx.textBaseline = "middle";
			ctx.fillText(
				project.title.slice(0, 40),
				boxX + Math.round(14 * scaleFactor),
				boxY + chromeHeight / 2,
			);
		} else {
			const dotY = boxY + chromeHeight / 2;
			const dotR = Math.max(3, Math.round(4.6 * scaleFactor));
			const startX = boxX + Math.round(16 * scaleFactor);
			const gap = Math.round(14 * scaleFactor);
			const colors = isLight
				? ["#7daab6", "#9cc0ca", "#b8d3db"]
				: ["#3ba7ba", "#2b6f7e", "#1f4c58"];
			for (let i = 0; i < 3; i++) {
				ctx.beginPath();
				ctx.arc(startX + i * gap, dotY, dotR, 0, Math.PI * 2);
				ctx.fillStyle = colors[i];
				ctx.fill();
			}
		}
	}

	// Video viewport with spring zoom and smooth cursor follow-pan
	const vidX = boxX;
	const vidY = boxY + chromeHeight;
	ctx.save();
	ctx.beginPath();
	ctx.rect(vidX, vidY, drawW, drawH);
	ctx.clip();

	// Critically-damped optical spring viewport (zero parabolic swerve, zero hard-wall clamp pop)
	const cam = sampleProjectCamera(project, srcW, srcH, drawW, drawH, vp.isPortraitFollow, timeMs);
	const zoomedW = drawW / cam.viewW;
	const zoomedH = drawH / cam.viewH;
	const clampedX = vidX - cam.viewLeft * zoomedW;
	const clampedY = vidY - cam.viewTop * zoomedH;

	if (source) {
		ctx.drawImage(source, clampedX, clampedY, zoomedW, zoomedH);
	} else {
		ctx.fillStyle = "#0b1c29";
		ctx.fillRect(vidX, vidY, drawW, drawH);
	}

	// Zoom-locked privacy blur, callout, arrow, highlight, and sticky note annotations
	const activeOverlays = evaluateOverlaysAt(project.overlays, timeMs);
	for (const ov of activeOverlays) {
		const accent = ov.color || (ov.kind === "highlight" ? "#5bc0d1" : "#3ba7ba");
		if (ov.kind === "arrow") {
			const x1 = clampedX + ov.x * zoomedW;
			const y1 = clampedY + ov.y * zoomedH;
			const x2 = clampedX + (ov.x + ov.w) * zoomedW;
			const y2 = clampedY + (ov.y + ov.h) * zoomedH;
			drawArrowOverlay(ctx, x1, y1, x2, y2, ov.label, accent, scaleFactor);
			continue;
		}
		const rx = clampedX + ov.x * zoomedW;
		const ry = clampedY + ov.y * zoomedH;
		const rw = Math.max(12, Math.abs(ov.w) * zoomedW);
		const rh = Math.max(12, Math.abs(ov.h) * zoomedH);
		if (ov.kind === "blur") {
			drawPrivacyBlurBox(ctx, rx, ry, rw, rh, ov.label, scaleFactor);
		} else if (ov.kind === "highlight") {
			drawHighlightStrip(ctx, rx, ry, rw, rh, accent, scaleFactor);
		} else if (ov.kind === "note") {
			drawNoteCardOverlay(ctx, rx, ry, rw, rh, ov.label, accent, scaleFactor);
		} else {
			drawCalloutBox(ctx, rx, ry, rw, rh, ov.label, accent, scaleFactor);
		}
	}

	const activeCursor = sampleCursorAt(project.cursorSamples, timeMs);

	// Spotlight focus dimmer following the zoomed cursor
	const spot = Math.max(0, Math.min(0.8, appearance.spotlightIntensity ?? 0));
	if (spot > 0.01) {
		const sx = activeCursor ? clampedX + activeCursor.normX * zoomedW : vidX + drawW * 0.5;
		const sy = activeCursor ? clampedY + activeCursor.normY * zoomedH : vidY + drawH * 0.5;
		const innerR = Math.round(185 * scaleFactor);
		const outerR = Math.round(Math.max(drawW, drawH) * 0.62);
		const grad = ctx.createRadialGradient(sx, sy, innerR, sx, sy, outerR);
		grad.addColorStop(0, "rgba(4, 12, 20, 0)");
		grad.addColorStop(1, `rgba(4, 12, 20, ${spot.toFixed(3)})`);
		ctx.fillStyle = grad;
		ctx.fillRect(vidX, vidY, drawW, drawH);
	}

	// 120Hz tapered cursor comet trail
	if (appearance.cursorTrail && project.cursorSamples.length > 1) {
		const trailSteps = 8;
		const trailSpanMs = 170;
		const pts: Array<{ x: number; y: number }> = [];
		for (let i = trailSteps; i >= 0; i--) {
			const sample = sampleCursorAt(
				project.cursorSamples,
				Math.max(0, timeMs - (trailSpanMs * i) / trailSteps),
			);
			if (sample) {
				pts.push({
					x: clampedX + sample.normX * zoomedW,
					y: clampedY + sample.normY * zoomedH,
				});
			}
		}
		for (let i = 1; i < pts.length; i++) {
			const alpha = (i / pts.length) * 0.42;
			ctx.beginPath();
			ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
			ctx.lineTo(pts[i].x, pts[i].y);
			ctx.strokeStyle = `rgba(59, 167, 186, ${alpha.toFixed(3)})`;
			ctx.lineWidth = Math.max(2, (i / pts.length) * 7.0 * scaleFactor);
			ctx.lineCap = "round";
			ctx.stroke();
		}
	}

	// Expanding click ripple + active click halo
	if (appearance.cursorHighlight) {
		const ripple = findRecentClickRipple(project.cursorSamples, timeMs);
		if (ripple) {
			const cx = clampedX + ripple.normX * zoomedW;
			const cy = clampedY + ripple.normY * zoomedH;
			const eased = easeOutCubic(ripple.progress);
			const r = Math.round((12 + eased * 30) * scaleFactor);
			const alpha = Math.max(0, 1 - eased);
			ctx.beginPath();
			ctx.arc(cx, cy, r, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(59, 167, 186, ${(alpha * 0.24).toFixed(3)})`;
			ctx.fill();
			ctx.lineWidth = Math.max(2, Math.round(2.5 * scaleFactor));
			ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
			ctx.stroke();
		} else if (activeCursor?.clicked) {
			const cx = clampedX + activeCursor.normX * zoomedW;
			const cy = clampedY + activeCursor.normY * zoomedH;
			ctx.beginPath();
			ctx.arc(cx, cy, Math.round(20 * scaleFactor), 0, Math.PI * 2);
			ctx.fillStyle = "rgba(34, 211, 238, 0.25)";
			ctx.fill();
			ctx.lineWidth = Math.max(2, Math.round(2.5 * scaleFactor));
			ctx.strokeStyle = "#22d3ee";
			ctx.stroke();
		}
	}

	// Crisp high-DPI vector Studio Pointer cursor
	if (activeCursor) {
		const cx = clampedX + activeCursor.normX * zoomedW;
		const cy = clampedY + activeCursor.normY * zoomedH;
		drawStudioPointer(ctx, cx, cy, activeCursor.clicked, appearance.cursorScale, scaleFactor);
	}

	ctx.restore();

	// Crisp subtle glass border around frame
	roundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
	ctx.lineWidth = Math.max(1, Math.round(1.2 * scaleFactor));
	ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
	ctx.stroke();
	ctx.restore();

	// Keystroke & Shortcut HUD pill
	if (appearance.keystrokeHud) {
		const ks = evaluateKeystrokeAt(project.keystrokes, timeMs);
		if (ks) {
			drawKeystrokeHud(
				ctx,
				ks.keys,
				ks.opacity,
				appearance.keystrokePosition ?? "bottom-left",
				canvasWidth,
				canvasHeight,
				scaleFactor,
			);
		}
	}

	// Auto-fitted high-contrast Step-Badge Caption Bar
	const caption = evaluateCaptionAt(project.captions, timeMs);
	if (caption) {
		const colonIdx = caption.indexOf(":");
		const hasStepBadge = colonIdx > 0 && colonIdx <= 18 && colonIdx < caption.length - 1;
		const badgeText = hasStepBadge ? caption.slice(0, colonIdx).trim() : "";
		const bodyText = hasStepBadge ? caption.slice(colonIdx + 1).trim() : caption;

		const baseFontSize = Math.round((vp.isPortraitFollow ? 20 : 22) * scaleFactor);
		const badgeFontSize = Math.round((vp.isPortraitFollow ? 15 : 16) * scaleFactor);
		const pillPadX = Math.round(16 * scaleFactor);
		const badgePadX = Math.round(12 * scaleFactor);
		const badgeGap = hasStepBadge ? Math.round(12 * scaleFactor) : 0;

		let badgeW = 0;
		if (hasStepBadge) {
			ctx.font = `700 ${badgeFontSize}px system-ui, -apple-system, sans-serif`;
			badgeW = Math.round(ctx.measureText(badgeText).width + badgePadX * 2);
		}

		let fontSize = baseFontSize;
		ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
		const maxOuterW = canvasWidth - Math.round(36 * scaleFactor);
		const maxBodyW = Math.max(120, maxOuterW - pillPadX * 2 - badgeW - badgeGap);
		const measuredBodyW = ctx.measureText(bodyText).width;
		if (measuredBodyW > maxBodyW) {
			fontSize = Math.max(12, Math.floor((fontSize * maxBodyW) / measuredBodyW));
			ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
		}
		const finalBodyW = ctx.measureText(bodyText).width;
		const pillH = Math.round(48 * scaleFactor);
		const pillW = Math.min(maxOuterW, Math.round(pillPadX * 2 + badgeW + badgeGap + finalBodyW));
		const pillX = Math.round((canvasWidth - pillW) / 2);
		const pillY = canvasHeight - pillH - Math.round(22 * scaleFactor);

		ctx.save();
		ctx.shadowColor = "rgba(2, 8, 16, 0.62)";
		ctx.shadowBlur = Math.round(18 * scaleFactor);
		ctx.shadowOffsetY = Math.round(6 * scaleFactor);
		roundedRectPath(ctx, pillX, pillY, pillW, pillH, Math.round(14 * scaleFactor));
		ctx.fillStyle = "rgba(4, 15, 24, 0.95)";
		ctx.fill();
		ctx.restore();

		roundedRectPath(ctx, pillX, pillY, pillW, pillH, Math.round(14 * scaleFactor));
		ctx.strokeStyle = "rgba(34, 211, 238, 0.85)";
		ctx.lineWidth = Math.max(1.5, 1.8 * scaleFactor);
		ctx.stroke();

		if (hasStepBadge) {
			const badgeH = Math.round(30 * scaleFactor);
			const bx = pillX + pillPadX;
			const by = pillY + Math.round((pillH - badgeH) / 2);
			roundedRectPath(ctx, bx, by, badgeW, badgeH, Math.round(9 * scaleFactor));
			ctx.fillStyle = "#06b6d4";
			ctx.fill();

			ctx.font = `700 ${badgeFontSize}px system-ui, -apple-system, sans-serif`;
			ctx.fillStyle = "#031824";
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			ctx.fillText(badgeText, bx + badgeW / 2, by + badgeH / 2 + 0.5);

			ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
			ctx.fillStyle = "#ffffff";
			ctx.textAlign = "left";
			ctx.textBaseline = "middle";
			ctx.fillText(
				bodyText,
				bx + badgeW + badgeGap,
				pillY + pillH / 2 + 0.5,
				Math.max(40, pillW - pillPadX * 2 - badgeW - badgeGap),
			);
		} else {
			ctx.fillStyle = "#ffffff";
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			ctx.fillText(bodyText, canvasWidth / 2, pillY + pillH / 2 + 0.5, pillW - pillPadX * 2);
		}
	}

	ctx.restore();
}
