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
		clicked: prev.clicked || s.clicked,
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
	scaleFactor: number,
): void {
	ctx.save();
	roundedRectPath(ctx, rx, ry, rw, rh, Math.round(10 * scaleFactor));
	ctx.fillStyle = "rgba(34, 211, 238, 0.09)";
	ctx.fill();
	ctx.strokeStyle = "#22d3ee";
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
		ctx.fillStyle = "#0891b2";
		ctx.fill();
		ctx.fillStyle = "#ffffff";
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		ctx.fillText(label.trim(), tagX + padX, tagY + tagH / 2 + 0.5);
	}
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
	const drawH = Math.min(availH, Math.round(availW * 1.14));
	const baseScale = Math.max(drawW / safeSrcW, drawH / safeSrcH);
	return { drawW, drawH, baseScale, isPortraitFollow: true };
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
			const dotR = Math.max(3, Math.round(5.0 * scaleFactor));
			const startX = boxX + Math.round(16 * scaleFactor);
			const gap = Math.round(15 * scaleFactor);
			const colors = ["#ff5f57", "#febc2e", "#28c840"];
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

	const zoom = evaluateZoomAt(project.zoomRegions, timeMs);
	const smoothCur = sampleSmoothedCursorAt(project.cursorSamples, timeMs);
	const portraitZoomScale = vp.isPortraitFollow ? 1 + (zoom.scale - 1) * 0.45 : zoom.scale;
	const zoomedW = srcW * vp.baseScale * portraitZoomScale;
	const zoomedH = srcH * vp.baseScale * portraitZoomScale;

	const baseFocusX = vp.isPortraitFollow ? (smoothCur?.normX ?? 0.5) : 0.5;
	const baseFocusY = vp.isPortraitFollow ? (smoothCur?.normY ?? 0.5) : 0.5;
	const panX = baseFocusX + (zoom.focusX - baseFocusX) * zoom.weight;
	const panY = baseFocusY + (zoom.focusY - baseFocusY) * zoom.weight;

	const offsetX = vidX + drawW * 0.5 - zoomedW * panX;
	const offsetY = vidY + drawH * 0.5 - zoomedH * panY;
	const clampedX = Math.min(vidX, Math.max(vidX + drawW - zoomedW, offsetX));
	const clampedY = Math.min(vidY, Math.max(vidY + drawH - zoomedH, offsetY));

	if (source) {
		ctx.drawImage(source, clampedX, clampedY, zoomedW, zoomedH);
	} else {
		ctx.fillStyle = "#0b1c29";
		ctx.fillRect(vidX, vidY, drawW, drawH);
	}

	// Zoom-locked privacy blur and callout annotations
	const activeOverlays = evaluateOverlaysAt(project.overlays, timeMs);
	for (const ov of activeOverlays) {
		const rx = clampedX + ov.x * zoomedW;
		const ry = clampedY + ov.y * zoomedH;
		const rw = Math.max(12, ov.w * zoomedW);
		const rh = Math.max(12, ov.h * zoomedH);
		if (ov.kind === "blur") {
			drawPrivacyBlurBox(ctx, rx, ry, rw, rh, ov.label, scaleFactor);
		} else {
			drawCalloutBox(ctx, rx, ry, rw, rh, ov.label, scaleFactor);
		}
	}

	const activeCursor = sampleCursorAt(project.cursorSamples, timeMs);

	// Spotlight focus dimmer following the zoomed cursor
	const spot = Math.max(0, Math.min(0.8, appearance.spotlightIntensity ?? 0));
	if (spot > 0.01) {
		const sx = activeCursor ? clampedX + activeCursor.normX * zoomedW : vidX + drawW * 0.5;
		const sy = activeCursor ? clampedY + activeCursor.normY * zoomedH : vidY + drawH * 0.5;
		const innerR = Math.round(105 * scaleFactor);
		const outerR = Math.round(Math.max(drawW, drawH) * 0.52);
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
			const alpha = (i / pts.length) * 0.45;
			ctx.beginPath();
			ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
			ctx.lineTo(pts[i].x, pts[i].y);
			ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
			ctx.lineWidth = Math.max(2, (i / pts.length) * 7.5 * scaleFactor);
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
			const r = Math.round((12 + eased * 32) * scaleFactor);
			const alpha = Math.max(0, 1 - eased);
			ctx.beginPath();
			ctx.arc(cx, cy, r, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(34, 211, 238, ${(alpha * 0.28).toFixed(3)})`;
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

	// Auto-fitted timed caption pill
	const caption = evaluateCaptionAt(project.captions, timeMs);
	if (caption) {
		let fontSize = Math.round((vp.isPortraitFollow ? 19 : 21) * scaleFactor);
		ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
		const maxTextW = canvasWidth * 0.82;
		const measuredW = ctx.measureText(caption).width;
		if (measuredW > maxTextW) {
			fontSize = Math.max(12, Math.floor((fontSize * maxTextW) / measuredW));
			ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
		}
		const metrics = ctx.measureText(caption);
		const pillPadX = Math.round(18 * scaleFactor);
		const pillH = Math.round(40 * scaleFactor);
		const pillW = Math.min(
			canvasWidth - Math.round(36 * scaleFactor),
			metrics.width + pillPadX * 2,
		);
		const pillX = Math.round((canvasWidth - pillW) / 2);
		const pillY = canvasHeight - pillH - Math.round(24 * scaleFactor);
		roundedRectPath(ctx, pillX, pillY, pillW, pillH, Math.round(12 * scaleFactor));
		ctx.fillStyle = "rgba(7, 19, 28, 0.88)";
		ctx.fill();
		ctx.strokeStyle = "rgba(34, 211, 238, 0.45)";
		ctx.lineWidth = Math.max(1, Math.round(1.5 * scaleFactor));
		ctx.stroke();
		ctx.fillStyle = "#f0fdff";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(caption, canvasWidth / 2, pillY + pillH / 2, pillW - pillPadX);
	}

	ctx.restore();
}
