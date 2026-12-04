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
}

export function evaluateZoomAt(regions: readonly ZoomRegion[], timeMs: number): ZoomState {
	const transitionMs = 320;
	for (const r of regions) {
		if (timeMs >= r.startMs && timeMs <= r.endMs) {
			const span = Math.max(1, r.endMs - r.startMs);
			const edge = Math.min(transitionMs, span * 0.35);
			let weight = 1;
			if (timeMs - r.startMs < edge) {
				weight = easeInOutCubic((timeMs - r.startMs) / edge);
			} else if (r.endMs - timeMs < edge) {
				weight = easeInOutCubic((r.endMs - timeMs) / edge);
			}
			return {
				scale: 1 + (Math.max(1, r.zoom) - 1) * weight,
				focusX: r.focusX,
				focusY: r.focusY,
			};
		}
	}
	return { scale: 1, focusX: 0.5, focusY: 0.5 };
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
	roundedRectPath(ctx, rx, ry, rw, rh, Math.round(8 * scaleFactor));
	ctx.clip();

	// Mosaic frosted blocks so credentials underneath are completely unreadable
	const block = Math.max(8, Math.round(12 * scaleFactor));
	const cols = Math.ceil(rw / block);
	const rows = Math.ceil(rh / block);
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			const shade = (r * 7 + c * 13) % 4;
			const tones = [
				"rgba(12, 28, 42, 0.94)",
				"rgba(18, 41, 59, 0.95)",
				"rgba(14, 34, 50, 0.93)",
				"rgba(24, 52, 74, 0.94)",
			];
			ctx.fillStyle = tones[shade];
			ctx.fillRect(rx + c * block, ry + r * block, block + 1, block + 1);
		}
	}
	ctx.restore();

	ctx.save();
	roundedRectPath(ctx, rx, ry, rw, rh, Math.round(8 * scaleFactor));
	ctx.strokeStyle = "rgba(34, 211, 238, 0.55)";
	ctx.lineWidth = Math.max(1.5, 1.8 * scaleFactor);
	ctx.setLineDash([Math.round(6 * scaleFactor), Math.round(4 * scaleFactor)]);
	ctx.stroke();
	ctx.setLineDash([]);

	if (label.trim()) {
		const fontSize = Math.max(10, Math.round(12 * scaleFactor));
		ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
		ctx.fillStyle = "rgba(224, 247, 255, 0.9)";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(label.trim(), rx + rw / 2, ry + rh / 2, Math.max(20, rw - 12));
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
	ctx.fillStyle = "rgba(34, 211, 238, 0.1)";
	ctx.fill();
	ctx.strokeStyle = "#22d3ee";
	ctx.lineWidth = Math.max(2, 2.5 * scaleFactor);
	ctx.stroke();

	if (label.trim()) {
		const fontSize = Math.max(11, Math.round(13 * scaleFactor));
		ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
		const textW = ctx.measureText(label.trim()).width;
		const padX = Math.round(10 * scaleFactor);
		const tagH = Math.round(24 * scaleFactor);
		const tagW = textW + padX * 2;
		const tagX = rx;
		const tagY = Math.max(4, ry - tagH - Math.round(6 * scaleFactor));
		roundedRectPath(ctx, tagX, tagY, tagW, tagH, Math.round(6 * scaleFactor));
		ctx.fillStyle = "#0891b2";
		ctx.fill();
		ctx.fillStyle = "#ffffff";
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		ctx.fillText(label.trim(), tagX + padX, tagY + tagH / 2);
	}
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
	ctx.fillStyle = "rgba(7, 19, 28, 0.88)";
	ctx.fill();
	ctx.strokeStyle = "rgba(34, 211, 238, 0.45)";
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
		ctx.strokeStyle = "rgba(103, 232, 249, 0.45)";
		ctx.lineWidth = Math.max(1, scaleFactor);
		ctx.stroke();

		ctx.fillStyle = "#e6f8ff";
		ctx.fillText(parts[i], curX + w / 2, capY + capH / 2 + 1);
		curX += w + gap;
	}

	ctx.restore();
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

	const scaleFactor = canvasHeight / 720;
	const pad = Math.round(appearance.padding * scaleFactor);
	const chromeHeight = appearance.frame === "none" ? 0 : Math.round(32 * scaleFactor);
	const radius = Math.round(appearance.borderRadius * scaleFactor);

	const availW = Math.max(20, canvasWidth - pad * 2);
	const availH = Math.max(20, canvasHeight - pad * 2 - chromeHeight);
	const srcW = Math.max(1, sourceWidth);
	const srcH = Math.max(1, sourceHeight);
	const fitScale = Math.min(availW / srcW, availH / srcH);
	const drawW = Math.round(srcW * fitScale);
	const drawH = Math.round(srcH * fitScale);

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
			const dotR = Math.max(3, Math.round(5.2 * scaleFactor));
			const startX = boxX + Math.round(16 * scaleFactor);
			const gap = Math.round(16 * scaleFactor);
			const colors = ["#ff5f57", "#febc2e", "#28c840"];
			for (let i = 0; i < 3; i++) {
				ctx.beginPath();
				ctx.arc(startX + i * gap, dotY, dotR, 0, Math.PI * 2);
				ctx.fillStyle = colors[i];
				ctx.fill();
			}
		}
	}

	// Video viewport with spring zoom
	const vidX = boxX;
	const vidY = boxY + chromeHeight;
	ctx.save();
	ctx.beginPath();
	ctx.rect(vidX, vidY, drawW, drawH);
	ctx.clip();

	const zoom = evaluateZoomAt(project.zoomRegions, timeMs);
	const zoomedW = drawW * zoom.scale;
	const zoomedH = drawH * zoom.scale;
	const offsetX = vidX + drawW * 0.5 - zoomedW * zoom.focusX;
	const offsetY = vidY + drawH * 0.5 - zoomedH * zoom.focusY;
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
		const innerR = Math.round(95 * scaleFactor);
		const outerR = Math.round(Math.max(drawW, drawH) * 0.48);
		const grad = ctx.createRadialGradient(sx, sy, innerR, sx, sy, outerR);
		grad.addColorStop(0, "rgba(4, 12, 20, 0)");
		grad.addColorStop(1, `rgba(4, 12, 20, ${spot.toFixed(3)})`);
		ctx.fillStyle = grad;
		ctx.fillRect(vidX, vidY, drawW, drawH);
	}

	// 120Hz tapered cursor comet trail
	if (appearance.cursorTrail && project.cursorSamples.length > 1) {
		const trailSteps = 8;
		const trailSpanMs = 180;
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
			const alpha = (i / pts.length) * 0.55;
			ctx.beginPath();
			ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
			ctx.lineTo(pts[i].x, pts[i].y);
			ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
			ctx.lineWidth = Math.max(2, (i / pts.length) * 8 * scaleFactor);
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

	ctx.restore();

	// Crisp subtle glass border around frame
	roundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
	ctx.lineWidth = Math.max(1, Math.round(1.2 * scaleFactor));
	ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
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

	// Timed caption pill
	const caption = evaluateCaptionAt(project.captions, timeMs);
	if (caption) {
		const fontSize = Math.round(22 * scaleFactor);
		ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
		const metrics = ctx.measureText(caption);
		const pillPadX = Math.round(20 * scaleFactor);
		const pillH = Math.round(42 * scaleFactor);
		const pillW = Math.min(
			canvasWidth - Math.round(40 * scaleFactor),
			metrics.width + pillPadX * 2,
		);
		const pillX = Math.round((canvasWidth - pillW) / 2);
		const pillY = canvasHeight - pillH - Math.round(26 * scaleFactor);
		roundedRectPath(ctx, pillX, pillY, pillW, pillH, Math.round(12 * scaleFactor));
		ctx.fillStyle = "rgba(7, 19, 28, 0.86)";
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
