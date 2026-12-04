import { describe, expect, it } from "vitest";
import { STRINGS } from "../i18n/strings";
import {
	evaluateCaptionAt,
	evaluateSpeedAt,
	evaluateZoomAt,
	resolveOutputDimensions,
	sampleCursorAt,
} from "../lib/compositor";
import { buildExportTimelineSamples } from "../lib/exporter";
import { GifLoopEncoder } from "../lib/gifEncoder";
import { BUILT_IN_STUDIO_PRESETS, DEFAULT_APPEARANCE, sameAppearance } from "../lib/presets";
import {
	countWordsFromHtml,
	DEMO_SCRIPT_TEMPLATE_HTML,
	estimateSpeakingSeconds,
	formatSpeakingEstimate,
} from "../lib/teleprompterMath";
import type { StudioProject } from "../types";

describe("i18n bilingual parity", () => {
	it("has 100% matching keys between Vietnamese and English", () => {
		const viKeys = Object.keys(STRINGS.vi).sort();
		const enKeys = Object.keys(STRINGS.en).sort();
		expect(viKeys).toEqual(enKeys);
		for (const k of enKeys) {
			expect(STRINGS.vi[k as keyof typeof STRINGS.vi].trim().length).toBeGreaterThan(0);
			expect(STRINGS.en[k as keyof typeof STRINGS.en].trim().length).toBeGreaterThan(0);
		}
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

	it("evaluates eased zoom, speed regions, captions, and interpolated cursor", () => {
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

		const cur = sampleCursorAt(
			[
				{ tMs: 0, x: 0, y: 0, normX: 0, normY: 0, clicked: false },
				{ tMs: 100, x: 100, y: 50, normX: 1, normY: 0.5, clicked: true },
			],
			50,
		);
		expect(cur?.normX).toBeCloseTo(0.5, 4);
		expect(cur?.clicked).toBe(true);
	});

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
		};
		const frames = buildExportTimelineSamples(proj, 30);
		expect(frames.length).toBe(30);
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
