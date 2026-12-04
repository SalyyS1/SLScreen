import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { detectDefaultLocale, STRINGS } from "../i18n/strings";
import { buildCameraTrack, sampleCameraAt } from "../lib/cameraSpring";
import {
	canvasPointToSourceNorm,
	computePortraitFollowViewport,
	computeViewportTransform,
	evaluateCaptionAt,
	evaluateKeystrokeAt,
	evaluateOverlaysAt,
	evaluateSpeedAt,
	evaluateZoomAt,
	formatChaptersBlock,
	generateSmartPaceRegions,
	resolveOutputDimensions,
	sampleCursorAt,
	sampleSmoothedCursorAt,
} from "../lib/compositor";
import { buildExportTimelineSamples, resolveSafeMediaDurationMs } from "../lib/exporter";
import { GifLoopEncoder } from "../lib/gifEncoder";
import { BUILT_IN_STUDIO_PRESETS, DEFAULT_APPEARANCE, sameAppearance } from "../lib/presets";
import { encodeQrSvgPath } from "../lib/qrSvg";
import {
	countWordsFromHtml,
	DEMO_SCRIPT_TEMPLATE_HTML,
	estimateSpeakingSeconds,
	formatSpeakingEstimate,
} from "../lib/teleprompterMath";
import type { StudioProject } from "../types";

describe("i18n bilingual parity and ASCII punctuation rules", () => {
	it("has 100% matching keys between Vietnamese and English with no banned characters", () => {
		const viKeys = Object.keys(STRINGS.vi).sort();
		const enKeys = Object.keys(STRINGS.en).sort();
		expect(viKeys).toEqual(enKeys);
		const banned = /[\u2013\u2014\u{1F300}-\u{1FAFF}]/u;
		for (const k of enKeys) {
			const viVal = STRINGS.vi[k as keyof typeof STRINGS.vi];
			const enVal = STRINGS.en[k as keyof typeof STRINGS.en];
			expect(viVal.trim().length).toBeGreaterThan(0);
			expect(enVal.trim().length).toBeGreaterThan(0);
			expect(banned.test(viVal)).toBe(false);
			expect(banned.test(enVal)).toBe(false);
		}
	});

	it("defaults to English out of the box and keeps GitHub Pages docs clean of banned characters", () => {
		expect(detectDefaultLocale()).toBe("en");
		const banned = /[\u2013\u2014\u{1F300}-\u{1FAFF}]/u;
		for (const rel of ["README.md", "docs/index.html", "docs/app.js", "docs/styles.css"]) {
			const txt = readFileSync(resolve(process.cwd(), rel), "utf8");
			expect(txt.length).toBeGreaterThan(200);
			expect(banned.test(txt)).toBe(false);
		}
		const html = readFileSync(resolve(process.cwd(), "docs/index.html"), "utf8");
		expect(html).toContain('lang="en"');
		expect(html).toContain("./studio/");
		expect(html).toContain("SLScreen_2.6.1_x64-setup.exe");
	});

	it("keeps app theme, studio presets, and GitHub Pages strictly flat monochromatic aqua with zero gradients", () => {
		const gradientPattern = /radial-gradient|linear-gradient|createLinearGradient/;
		for (const rel of [
			"src/styles/crystal-aqua.css",
			"src/lib/presets.ts",
			"docs/styles.css",
			"docs/app.js",
		]) {
			const txt = readFileSync(resolve(process.cwd(), rel), "utf8");
			expect(gradientPattern.test(txt)).toBe(false);
		}
		for (const preset of BUILT_IN_STUDIO_PRESETS) {
			expect(preset.appearance.wallpaper).toMatch(/^#[0-9a-f]{6}$/i);
		}
		expect(DEFAULT_APPEARANCE.wallpaper).toMatch(/^#[0-9a-f]{6}$/i);
	});
});

describe("SLScreen Studio Presets", () => {
	it("ships 5 unique studio presets with distinct appearances", () => {
		expect(BUILT_IN_STUDIO_PRESETS).toHaveLength(5);
		const ids = new Set(BUILT_IN_STUDIO_PRESETS.map((p) => p.id));
		expect(ids.size).toBe(5);
		for (let i = 0; i < BUILT_IN_STUDIO_PRESETS.length; i++) {
			for (let j = i + 1; j < BUILT_IN_STUDIO_PRESETS.length; j++) {
				expect(
					sameAppearance(
						BUILT_IN_STUDIO_PRESETS[i].appearance,
						BUILT_IN_STUDIO_PRESETS[j].appearance,
					),
				).toBe(false);
			}
		}
	});
});

describe("compositor math and timeline sampling", () => {
	it("computes even output dimensions for every aspect ratio", () => {
		expect(resolveOutputDimensions("16:9", 1080)).toEqual({ width: 1920, height: 1080 });
		expect(resolveOutputDimensions("9:16", 1080)).toEqual({ width: 1080, height: 1920 });
		expect(resolveOutputDimensions("1:1", 720)).toEqual({ width: 720, height: 720 });
		expect(resolveOutputDimensions("4:3", 720)).toEqual({ width: 960, height: 720 });
	});

	it("evaluates eased zoom, speed regions, captions, keystrokes, overlays, and cursor", () => {
		const zoom = evaluateZoomAt(
			[{ id: "z1", startMs: 1000, endMs: 3000, zoom: 2.0, focusX: 0.3, focusY: 0.4 }],
			2000,
		);
		expect(zoom.scale).toBeCloseTo(2.0, 2);
		expect(zoom.focusX).toBe(0.3);

		expect(evaluateSpeedAt([{ id: "s1", startMs: 1000, endMs: 2000, rate: 2 }], 1500)).toBe(2);
		expect(evaluateSpeedAt([], 1500)).toBe(1);

		expect(
			evaluateCaptionAt([{ id: "c1", startMs: 500, endMs: 1500, text: "Crystal Aqua" }], 900),
		).toBe("Crystal Aqua");

		const ks = evaluateKeystrokeAt(
			[{ id: "k1", startMs: 1000, endMs: 2500, keys: "Ctrl + Shift + B" }],
			1750,
		);
		expect(ks?.keys).toBe("Ctrl + Shift + B");
		expect(ks?.opacity).toBeCloseTo(1, 2);

		const ov = evaluateOverlaysAt(
			[
				{
					id: "ov1",
					kind: "blur",
					startMs: 0,
					endMs: 4000,
					x: 0.2,
					y: 0.4,
					w: 0.3,
					h: 0.1,
					label: "Hidden",
				},
			],
			1200,
		);
		expect(ov).toHaveLength(1);
		expect(ov[0].kind).toBe("blur");

		const cursorTrack = [
			{ tMs: 0, x: 0, y: 0, normX: 0, normY: 0, clicked: false },
			{ tMs: 200, x: 100, y: 50, normX: 1, normY: 0.5, clicked: true },
			{ tMs: 260, x: 100, y: 50, normX: 1, normY: 0.5, clicked: true },
		];
		const curMid = sampleCursorAt(cursorTrack, 100);
		expect(curMid?.normX).toBeCloseTo(0.5, 4);
		expect(curMid?.clicked).toBe(false);
		const curAt = sampleCursorAt(cursorTrack, 190);
		expect(curAt?.clicked).toBe(true);
		const curHeld = sampleCursorAt(cursorTrack, 230);
		expect(curHeld?.clicked).toBe(true);
	});

	it("detects idle cursor gaps for Smart Pace and formats chapter timestamps", () => {
		const samples = [
			{ tMs: 0, x: 200, y: 200, normX: 0.2, normY: 0.2, clicked: false },
			{ tMs: 1200, x: 201, y: 200, normX: 0.201, normY: 0.2, clicked: false },
			{ tMs: 3600, x: 201, y: 201, normX: 0.201, normY: 0.201, clicked: false },
			{ tMs: 4000, x: 700, y: 500, normX: 0.7, normY: 0.5, clicked: true },
		];
		const paced = generateSmartPaceRegions(samples, [], 5000);
		expect(paced).toHaveLength(1);
		expect(paced[0].rate).toBeCloseTo(2.2, 2);

		const block = formatChaptersBlock([
			{ id: "c2", tMs: 75_000, title: "Quick Publish" },
			{ id: "c1", tMs: 0, title: "Intro" },
		]);
		expect(block).toBe("00:00 Intro\n01:15 Quick Publish");
	});

	it("smoothly interpolates cursor follow-pan and bridges consecutive zoom regions", () => {
		const samples = [
			{ tMs: 0, x: 100, y: 100, normX: 0.1, normY: 0.2, clicked: false },
			{ tMs: 500, x: 900, y: 400, normX: 0.9, normY: 0.6, clicked: false },
		];
		const smoothed = sampleSmoothedCursorAt(samples, 500, 400);
		expect(smoothed).not.toBeNull();
		expect(smoothed?.normX).toBeGreaterThan(0.5);
		expect(smoothed?.normX).toBeLessThan(0.95);

		const bridged = evaluateZoomAt(
			[
				{ id: "z1", startMs: 0, endMs: 1000, zoom: 1.8, focusX: 0.2, focusY: 0.3 },
				{ id: "z2", startMs: 1300, endMs: 2500, zoom: 2.0, focusX: 0.8, focusY: 0.7 },
			],
			1150,
		);
		expect(bridged.scale).toBeCloseTo(1.9, 1);
		expect(bridged.focusX).toBeCloseTo(0.5, 1);

		const vp = computePortraitFollowViewport("9:16", 1600, 900, 1008, 1840);
		expect(vp.isPortraitFollow).toBe(true);
		expect(vp.drawW).toBe(1008);
		expect(vp.drawH).toBe(Math.round(1008 * 0.86));
		expect(vp.baseScale * 1600).toBeGreaterThan(vp.drawW);
	});
});

describe("Cinema Spring & Deadzone Camera Engine", () => {
	it("prevents yo-yo pumping between close zoom regions and keeps bounds inside [0, 1]", () => {
		const track = buildCameraTrack(
			[
				{ id: "z1", startMs: 1000, endMs: 3000, zoom: 1.45, focusX: 0.35, focusY: 0.4 },
				{ id: "z2", startMs: 4200, endMs: 6500, zoom: 1.45, focusX: 0.72, focusY: 0.55 },
			],
			[],
			8000,
			1600,
			900,
			1600,
			900,
			false,
			"balanced",
		);
		// Across the 1200ms gap, zoom must NOT yo-yo back out toward 1.0x
		for (let t = 2200; t <= 5800; t += 100) {
			const cam = sampleCameraAt(track, t);
			expect(cam.viewW).toBeLessThan(0.75);
		}
		// Verify strict [0, 1] bounds and C1 smoothness across entire track
		for (let i = 0; i < track.count; i++) {
			const off = i * 4;
			const l = track.data[off];
			const tp = track.data[off + 1];
			const w = track.data[off + 2];
			const h = track.data[off + 3];
			expect(l).toBeGreaterThanOrEqual(-1e-6);
			expect(tp).toBeGreaterThanOrEqual(-1e-6);
			expect(l + w).toBeLessThanOrEqual(1.0001);
			expect(tp + h).toBeLessThanOrEqual(1.0001);
			if (i > 0) {
				expect(Math.abs(l - track.data[off - 4])).toBeLessThan(0.015);
			}
		}
	});

	it("holds camera tripod-steady when cursor has micro-tremor inside deadzone", () => {
		const samples = [];
		for (let t = 0; t <= 6000; t += 50) {
			// Realistic +/- 0.012 (~20px) hand micro-tremor around (0.55, 0.45) stays locked out
			const wiggle = Math.sin(t / 250) * 0.012;
			samples.push({
				tMs: t,
				x: Math.round((0.55 + wiggle) * 1600),
				y: Math.round((0.45 + wiggle * 0.5) * 900),
				normX: 0.55 + wiggle,
				normY: 0.45 + wiggle * 0.5,
				clicked: false,
			});
		}
		const track = buildCameraTrack(
			[{ id: "z1", startMs: 0, endMs: 6000, zoom: 1.8, focusX: 0.55, focusY: 0.45 }],
			samples,
			6000,
			1600,
			900,
			1600,
			900,
			false,
			"snappy",
		);
		const a = sampleCameraAt(track, 3000);
		const b = sampleCameraAt(track, 5000);
		expect(Math.abs(b.viewLeft - a.viewLeft)).toBeLessThan(1e-4);
		expect(Math.abs(b.viewTop - a.viewTop)).toBeLessThan(1e-4);
	});

	it("follows cursor smoothly across distant UI targets inside a zoom region", () => {
		const samples = [];
		for (let t = 0; t <= 5000; t += 33) {
			const k = t <= 1200 ? 0 : t >= 2600 ? 1 : (t - 1200) / 1400;
			const nx = 0.22 + (0.82 - 0.22) * k;
			const ny = 0.32 + (0.14 - 0.32) * k;
			samples.push({
				tMs: t,
				x: Math.round(nx * 1600),
				y: Math.round(ny * 900),
				normX: nx,
				normY: ny,
				clicked: false,
			});
		}
		const track = buildCameraTrack(
			[{ id: "z1", startMs: 0, endMs: 5000, zoom: 1.85, focusX: 0.22, focusY: 0.32 }],
			samples,
			5000,
			1600,
			900,
			1600,
			900,
			false,
			"balanced",
		);
		const early = sampleCameraAt(track, 1000);
		const late = sampleCameraAt(track, 3600);
		const earlyCx = early.viewLeft + early.viewW * 0.5;
		const lateCx = late.viewLeft + late.viewW * 0.5;
		expect(lateCx - earlyCx).toBeGreaterThan(0.35);
		// Cursor at (0.82, 0.14) stays comfortably framed inside zoomed viewport
		expect(0.82).toBeGreaterThanOrEqual(late.viewLeft + late.viewW * 0.08);
		expect(0.82).toBeLessThanOrEqual(late.viewLeft + late.viewW * 0.92);
		expect(0.14).toBeGreaterThanOrEqual(late.viewTop);
		expect(0.14).toBeLessThanOrEqual(late.viewTop + late.viewH * 0.92);
	});

	it("zooms along a straight optical ray with zero parabolic sideways swerve", () => {
		const track = buildCameraTrack(
			[{ id: "z1", startMs: 0, endMs: 4000, zoom: 1.5, focusX: 0.64, focusY: 0.42 }],
			[],
			4000,
			1600,
			900,
			1600,
			900,
			false,
			"balanced",
		);
		const settled = sampleCameraAt(track, 3500);
		const pStarX = settled.viewLeft / (1 - settled.viewW);
		for (let t = 100; t <= 2000; t += 100) {
			const cam = sampleCameraAt(track, t);
			if (1 - cam.viewW > 0.01) {
				const screenX = (pStarX - cam.viewLeft) / cam.viewW;
				expect(screenX).toBeCloseTo(pStarX, 3);
			}
		}
	});
});

describe("export timeline sampling", () => {
	it("advances export timeline faster inside speed regions", () => {
		const proj: StudioProject = {
			id: "p1",
			title: "Demo",
			createdAt: "2026-01-01T00:00:00Z",
			videoPath: "demo.mp4",
			webcamPath: null,
			cursorPath: null,
			durationMs: 2000,
			width: 1920,
			height: 1080,
			trimStartMs: 0,
			trimEndMs: 2000,
			appearance: DEFAULT_APPEARANCE,
			zoomRegions: [],
			speedRegions: [{ id: "sp1", startMs: 0, endMs: 2000, rate: 2 }],
			captions: [],
			cursorSamples: [],
			keystrokes: [],
			overlays: [],
			chapters: [],
		};
		const frames = buildExportTimelineSamples(proj, 30);
		expect(frames.length).toBe(30);
	});

	it("supports 3-minute+ 60fps timelines and protects fragmented MP4 durations from truncation", () => {
		const longTake: StudioProject = {
			id: "p3m",
			title: "3m Take",
			createdAt: "2026-01-01T00:00:00Z",
			videoPath: "C:\\Users\\demo\\Videos\\SLScreen\\take.mp4",
			webcamPath: null,
			cursorPath: null,
			durationMs: 180_000,
			width: 1920,
			height: 1080,
			trimStartMs: 0,
			trimEndMs: 180_000,
			appearance: DEFAULT_APPEARANCE,
			zoomRegions: [],
			speedRegions: [],
			captions: [],
			cursorSamples: [
				{ tMs: 0, x: 100, y: 100, normX: 0.1, normY: 0.1, clicked: false },
				{ tMs: 180_000, x: 960, y: 540, normX: 0.5, normY: 0.5, clicked: true },
			],
			keystrokes: [],
			overlays: [],
			chapters: [],
		};

		const frames = buildExportTimelineSamples(longTake, 60);
		expect(frames.length).toBeGreaterThanOrEqual(10_799);
		expect(frames.length).toBeLessThanOrEqual(10_801);

		// Fragmented MP4 reporting 1.0s or Infinity must never truncate a 3-minute project
		expect(resolveSafeMediaDurationMs(longTake, 1.0)).toBeNull();
		expect(resolveSafeMediaDurationMs(longTake, Number.POSITIVE_INFINITY)).toBeNull();

		// Previously truncated project self-heals back up to telemetry duration
		const truncated = { ...longTake, durationMs: 1000, trimEndMs: 1000 };
		expect(resolveSafeMediaDurationMs(truncated, 1.0)).toBe(180_000);
	});

	it("maps interactive preview canvas clicks back to normalized source coordinates", () => {
		const proj: StudioProject = {
			id: "p-map",
			title: "Map",
			createdAt: "2026-01-01T00:00:00Z",
			videoPath: "demo.mp4",
			webcamPath: null,
			cursorPath: null,
			durationMs: 4000,
			width: 1920,
			height: 1080,
			trimStartMs: 0,
			trimEndMs: 4000,
			appearance: { ...DEFAULT_APPEARANCE, padding: 0, frame: "none" },
			zoomRegions: [],
			speedRegions: [],
			captions: [],
			cursorSamples: [],
			keystrokes: [],
			overlays: [
				{
					id: "ov-note",
					kind: "note",
					startMs: 0,
					endMs: 4000,
					x: 0.25,
					y: 0.25,
					w: 0.2,
					h: 0.08,
					label: "Note",
					color: "#facc15",
				},
			],
			chapters: [],
		};
		const xf = computeViewportTransform(proj, 1920, 1080, 1280, 720, 1000);
		const center = canvasPointToSourceNorm(xf, 640, 360);
		expect(center.normX).toBeCloseTo(0.5, 3);
		expect(center.normY).toBeCloseTo(0.5, 3);
		expect(evaluateOverlaysAt(proj.overlays, 1000)[0].color).toBe("#facc15");
	});
});

describe("QR Code SVG encoder", () => {
	it("generates a deterministic Version 3+ SVG QR matrix for public share URLs", () => {
		const res = encodeQrSvgPath("https://files.catbox.moe/slscreen21.mp4");
		expect(res.version).toBeGreaterThanOrEqual(3);
		expect(res.size).toBe(17 + res.version * 4 + 4);
		expect(res.pathD.startsWith("M")).toBe(true);
		// Top-left finder corner (0,0) is always dark
		expect(res.modules[0]).toBe(1);
	});
});

describe("GIF89a loop encoder", () => {
	it("produces a valid GIF89a binary with NETSCAPE2.0 loop block and trailer", () => {
		const enc = new GifLoopEncoder(4, 4, true);
		const frame = new Uint8ClampedArray(4 * 4 * 4);
		for (let i = 0; i < frame.length; i += 4) {
			frame[i] = 6;
			frame[i + 1] = 182;
			frame[i + 2] = 212;
			frame[i + 3] = 255;
		}
		enc.addFrame(frame, 66);
		const bytes = enc.finish();
		const header = String.fromCharCode(...bytes.slice(0, 6));
		expect(header).toBe("GIF89a");
		expect(bytes[bytes.length - 1]).toBe(0x3b);
		expect(bytes.length).toBeGreaterThan(800);
	});
});

describe("Smart Teleprompter speaking meter", () => {
	it("counts Vietnamese and English words and formats speaking duration", () => {
		expect(countWordsFromHtml("")).toBe(0);
		expect(countWordsFromHtml("<p>Xin chào <strong>SLScreen</strong> v2</p>")).toBe(4);
		expect(countWordsFromHtml(DEMO_SCRIPT_TEMPLATE_HTML)).toBeGreaterThan(25);
		expect(estimateSpeakingSeconds(65, 130)).toBe(30);
		expect(formatSpeakingEstimate(0)).toBe("0s");
		expect(formatSpeakingEstimate(45)).toBe("~45s");
		expect(formatSpeakingEstimate(60)).toBe("~1m");
		expect(formatSpeakingEstimate(95)).toBe("~1m 35s");
	});
});
