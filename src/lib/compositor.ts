import type {
	AspectRatioId,
	CaptionCue,
	CursorSample,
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

	// Optional cursor click highlight ring
	if (appearance.cursorHighlight) {
		const cursor = sampleCursorAt(project.cursorSamples, timeMs);
		if (cursor?.clicked) {
			const cx = clampedX + cursor.normX * zoomedW;
			const cy = clampedY + cursor.normY * zoomedH;
			ctx.beginPath();
			ctx.arc(cx, cy, Math.round(22 * scaleFactor), 0, Math.PI * 2);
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
