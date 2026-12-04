import type { CameraSpringId, CursorSample, StudioProject, ZoomRegion } from "../types";

export interface CameraViewport {
	viewLeft: number;
	viewTop: number;
	viewW: number;
	viewH: number;
}

export interface CameraTrack {
	stepMs: number;
	durationMs: number;
	count: number;
	data: Float32Array;
}

const STEP_MS = 1000 / 120;
const BRIDGE_GAP_MS = 1600;

export function stepCriticallyDamped(
	pos: number,
	vel: number,
	target: number,
	omega: number,
	dtSec: number,
): [number, number] {
	const delta = pos - target;
	const expTerm = Math.exp(-omega * dtSec);
	const c1 = vel + omega * delta;
	const nextPos = target + (delta + c1 * dtSec) * expTerm;
	const nextVel = (vel - c1 * omega * dtSec) * expTerm;
	return [nextPos, nextVel];
}

function springOmegas(preset: CameraSpringId | undefined): { omegaIn: number; omegaOut: number } {
	switch (preset) {
		case "gentle":
			return { omegaIn: 4.4, omegaOut: 3.8 };
		case "snappy":
			return { omegaIn: 8.0, omegaOut: 6.6 };
		default:
			return { omegaIn: 5.8, omegaOut: 4.8 };
	}
}

function sampleRawCursor(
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

function bridgeCloseZoomRegions(regions: readonly ZoomRegion[]): ZoomRegion[] {
	if (regions.length <= 1) return regions.map((r) => ({ ...r }));
	const sorted = [...regions].sort((a, b) => a.startMs - b.startMs).map((r) => ({ ...r }));
	for (let i = 1; i < sorted.length; i++) {
		const prev = sorted[i - 1];
		const cur = sorted[i];
		if (cur.startMs > prev.endMs && cur.startMs - prev.endMs <= BRIDGE_GAP_MS) {
			const mid = Math.round((prev.endMs + cur.startMs) * 0.5);
			prev.endMs = mid;
			cur.startMs = mid;
		}
	}
	return sorted;
}

function applyEdgeMagnets(
	anchorX: number,
	anchorY: number,
	tw: number,
	th: number,
	curX: number | null,
): { left: number; top: number } {
	let left = anchorX - tw * 0.5;
	let top = anchorY - th * 0.5;

	// Edge-flush magnets keep margins clean instead of slicing a few letters off borders
	if (left < 0.065) {
		left = 0;
	} else if (curX !== null && curX >= 0.25 && left >= 0.065 && left < 0.24 && 0.185 + tw <= 1.0) {
		// Align cleanly to desktop app main-content pane seam (~18.5% sidebar width)
		left = 0.185;
	} else if (left + tw > 0.955) {
		left = 1 - tw;
	}

	if (top < 0.06) {
		top = 0;
	} else if (top + th > 0.94) {
		top = 1 - th;
	}

	left = Math.max(0, Math.min(1 - tw, left));
	top = Math.max(0, Math.min(1 - th, top));
	return { left, top };
}

export function buildCameraTrack(
	zoomRegions: readonly ZoomRegion[],
	cursorSamples: readonly CursorSample[],
	durationMs: number,
	srcW: number,
	srcH: number,
	drawW: number,
	drawH: number,
	isPortraitFollow: boolean,
	springPreset: CameraSpringId = "balanced",
): CameraTrack {
	const safeDur = Math.max(200, Math.round(durationMs));
	const count = Math.max(2, Math.ceil(safeDur / STEP_MS) + 1);
	const data = new Float32Array(count * 4);
	const bridged = bridgeCloseZoomRegions(zoomRegions);
	const { omegaIn, omegaOut } = springOmegas(springPreset);
	const dtSec = STEP_MS / 1000;

	const safeSrcW = Math.max(1, srcW);
	const safeSrcH = Math.max(1, srcH);
	const baseViewH = 1.0;
	const baseViewW = isPortraitFollow
		? Math.min(1.0, (Math.max(1, drawW) / Math.max(1, drawH)) * (safeSrcH / safeSrcW))
		: 1.0;

	// Initialize at t=0 box cleanly without startup jump
	const firstCur = sampleRawCursor(cursorSamples, 0);
	let anchorX = firstCur ? firstCur.normX : 0.5;
	let anchorY = firstCur ? firstCur.normY : 0.5;
	let activeRegionId: string | null = null;

	const initBox = isPortraitFollow
		? applyEdgeMagnets(anchorX, 0.5, baseViewW, baseViewH, firstCur?.normX ?? null)
		: { left: 0, top: 0 };

	let vLeft = initBox.left;
	let vTop = initBox.top;
	let vW = baseViewW;
	let vH = baseViewH;
	let velLeft = 0;
	let velTop = 0;
	let velW = 0;
	let velH = 0;

	let regionIdx = 0;

	for (let i = 0; i < count; i++) {
		const tMs = i * STEP_MS;
		while (regionIdx < bridged.length && bridged[regionIdx].endMs < tMs) {
			regionIdx++;
		}
		const reg =
			regionIdx < bridged.length &&
			bridged[regionIdx].startMs <= tMs &&
			bridged[regionIdx].endMs >= tMs
				? bridged[regionIdx]
				: null;

		const cur = sampleRawCursor(cursorSamples, tMs);

		let tw = baseViewW;
		let th = baseViewH;
		let tLeft = 0;
		let tTop = 0;

		if (reg) {
			const effZoom = isPortraitFollow
				? 1 + (Math.min(Math.max(1, reg.zoom), 1.55) - 1) * 0.35
				: Math.max(1, reg.zoom);
			tw = Math.min(1.0, baseViewW / effZoom);
			th = Math.min(1.0, baseViewH / effZoom);

			if (activeRegionId !== reg.id) {
				activeRegionId = reg.id;
				anchorX = reg.focusX;
				anchorY = reg.focusY;
			} else if (cur) {
				// Comfort Deadzone ("Lock-Off Safe-Box"): zero camera drift while cursor stays inside middle 48-60%
				const dzX = tw * (isPortraitFollow ? 0.3 : 0.24);
				const dzY = th * 0.24;
				if (cur.normX > anchorX + dzX) anchorX = cur.normX - dzX;
				else if (cur.normX < anchorX - dzX) anchorX = cur.normX + dzX;
				if (cur.normY > anchorY + dzY) anchorY = cur.normY - dzY;
				else if (cur.normY < anchorY - dzY) anchorY = cur.normY + dzY;
			}

			const snapped = applyEdgeMagnets(anchorX, anchorY, tw, th, cur?.normX ?? anchorX);
			tLeft = snapped.left;
			tTop = snapped.top;
		} else {
			activeRegionId = null;
			if (isPortraitFollow) {
				if (cur) {
					const dzX = baseViewW * 0.3;
					if (cur.normX > anchorX + dzX) anchorX = cur.normX - dzX;
					else if (cur.normX < anchorX - dzX) anchorX = cur.normX + dzX;
				}
				const snapped = applyEdgeMagnets(anchorX, 0.5, baseViewW, baseViewH, cur?.normX ?? anchorX);
				tLeft = snapped.left;
				tTop = snapped.top;
			} else {
				tLeft = 0;
				tTop = 0;
			}
		}

		// Use identical omega across all 4 bounds so optical zoom stays on a straight ray with zero swerve
		const zoomingOut = tw > vW + 0.004;
		const omega = zoomingOut ? omegaOut : omegaIn;

		[vLeft, velLeft] = stepCriticallyDamped(vLeft, velLeft, tLeft, omega, dtSec);
		[vTop, velTop] = stepCriticallyDamped(vTop, velTop, tTop, omega, dtSec);
		[vW, velW] = stepCriticallyDamped(vW, velW, tw, omega, dtSec);
		[vH, velH] = stepCriticallyDamped(vH, velH, th, omega, dtSec);

		// Numerical guard for floating-point epsilon
		const safeW = Math.max(0.15, Math.min(1.0, vW));
		const safeH = Math.max(0.15, Math.min(1.0, vH));
		const safeL = Math.max(0, Math.min(1 - safeW, vLeft));
		const safeT = Math.max(0, Math.min(1 - safeH, vTop));

		const off = i * 4;
		data[off] = safeL;
		data[off + 1] = safeT;
		data[off + 2] = safeW;
		data[off + 3] = safeH;
	}

	return { stepMs: STEP_MS, durationMs: safeDur, count, data };
}

export function sampleCameraAt(track: CameraTrack, timeMs: number): CameraViewport {
	const clamped = Math.max(0, Math.min(track.durationMs, timeMs));
	const fIdx = clamped / track.stepMs;
	const i0 = Math.min(track.count - 1, Math.floor(fIdx));
	const i1 = Math.min(track.count - 1, i0 + 1);
	const alpha = fIdx - i0;
	const o0 = i0 * 4;
	const o1 = i1 * 4;
	return {
		viewLeft: track.data[o0] + (track.data[o1] - track.data[o0]) * alpha,
		viewTop: track.data[o0 + 1] + (track.data[o1 + 1] - track.data[o0 + 1]) * alpha,
		viewW: track.data[o0 + 2] + (track.data[o1 + 2] - track.data[o0 + 2]) * alpha,
		viewH: track.data[o0 + 3] + (track.data[o1 + 3] - track.data[o0 + 3]) * alpha,
	};
}

let cachedKey = "";
let cachedTrack: CameraTrack | null = null;

function buildTrackKey(
	project: StudioProject,
	srcW: number,
	srcH: number,
	drawW: number,
	drawH: number,
	isPortraitFollow: boolean,
): string {
	const zKey = project.zoomRegions
		.map(
			(z) =>
				`${z.id}:${z.startMs}-${z.endMs}:${z.zoom.toFixed(2)}@${z.focusX.toFixed(3)},${z.focusY.toFixed(3)}`,
		)
		.join("|");
	const cLen = project.cursorSamples.length;
	const cLast = cLen > 0 ? project.cursorSamples[cLen - 1] : null;
	return [
		project.id,
		project.durationMs,
		srcW,
		srcH,
		drawW,
		drawH,
		isPortraitFollow ? 1 : 0,
		project.appearance.cameraSpring ?? "balanced",
		cLen,
		cLast ? `${cLast.tMs}:${cLast.normX.toFixed(2)}` : "0",
		zKey,
	].join("#");
}

export function sampleProjectCamera(
	project: StudioProject,
	srcW: number,
	srcH: number,
	drawW: number,
	drawH: number,
	isPortraitFollow: boolean,
	timeMs: number,
): CameraViewport {
	const key = buildTrackKey(project, srcW, srcH, drawW, drawH, isPortraitFollow);
	if (!cachedTrack || cachedKey !== key) {
		cachedKey = key;
		cachedTrack = buildCameraTrack(
			project.zoomRegions,
			project.cursorSamples,
			project.durationMs,
			srcW,
			srcH,
			drawW,
			drawH,
			isPortraitFollow,
			project.appearance.cameraSpring ?? "balanced",
		);
	}
	return sampleCameraAt(cachedTrack, timeMs);
}
