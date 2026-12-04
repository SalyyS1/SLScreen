import type { StudioPreset, StyleAppearance } from "../types";

export const DEFAULT_APPEARANCE: StyleAppearance = {
	wallpaper: "linear-gradient(135deg, #06233b, #06b6d4)",
	aspectRatio: "16:9",
	frame: "macos-dark",
	padding: 46,
	borderRadius: 16,
	shadowIntensity: 0.72,
	cursorScale: 1.0,
	cursorHighlight: true,
	webcamPip: false,
	webcamRoundness: 0.25,
	webcamAnchor: "bottom-right",
	webcamMirror: true,
	spotlightIntensity: 0,
	cursorTrail: false,
	keystrokeHud: true,
	keystrokePosition: "bottom-left",
	cameraSpring: "balanced",
};

export const BUILT_IN_STUDIO_PRESETS: readonly StudioPreset[] = [
	{
		id: "studio:crystal-aqua",
		name: "Crystal Aqua Showcase",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "linear-gradient(135deg, #06233b, #06b6d4)",
			aspectRatio: "16:9",
			frame: "macos-dark",
			padding: 46,
			borderRadius: 16,
			shadowIntensity: 0.72,
			cursorTrail: true,
		},
	},
	{
		id: "studio:reels-vertical",
		name: "Reels / TikTok / Shorts",
		badge: "9:16",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "linear-gradient(135deg, #0891b2, #3b82f6)",
			aspectRatio: "9:16",
			frame: "none",
			padding: 28,
			borderRadius: 18,
			shadowIntensity: 0.65,
			spotlightIntensity: 0.32,
			cursorTrail: true,
		},
	},
	{
		id: "studio:white-bento",
		name: "Minimal White Bento",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "linear-gradient(135deg, #f8fafc, #e2e8f0)",
			aspectRatio: "16:9",
			frame: "macos-light",
			padding: 52,
			borderRadius: 14,
			shadowIntensity: 0.45,
		},
	},
	{
		id: "studio:midnight-cinema",
		name: "Deep Midnight Cinema",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "linear-gradient(135deg, #07131c, #0e7490)",
			aspectRatio: "16:9",
			frame: "none",
			padding: 56,
			borderRadius: 14,
			shadowIntensity: 0.85,
		},
	},
	{
		id: "studio:raw-tutorial",
		name: "Raw Fullscreen Tutorial",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "#07131c",
			aspectRatio: "16:9",
			frame: "none",
			padding: 0,
			borderRadius: 0,
			shadowIntensity: 0,
		},
	},
];

export const STUDIO_GRADIENTS: readonly { name: string; css: string; stops: [string, string] }[] = [
	{
		name: "Crystal Aqua",
		css: "linear-gradient(135deg, #06233b, #06b6d4)",
		stops: ["#06233b", "#06b6d4"],
	},
	{
		name: "Deep Ocean",
		css: "linear-gradient(135deg, #07131c, #0e7490)",
		stops: ["#07131c", "#0e7490"],
	},
	{
		name: "Aqua Breeze",
		css: "linear-gradient(135deg, #0891b2, #38bdf8)",
		stops: ["#0891b2", "#38bdf8"],
	},
	{
		name: "Clean Bento",
		css: "linear-gradient(135deg, #f8fafc, #e2e8f0)",
		stops: ["#f8fafc", "#e2e8f0"],
	},
	{
		name: "Royal Cobalt",
		css: "linear-gradient(135deg, #0891b2, #3b82f6)",
		stops: ["#0891b2", "#3b82f6"],
	},
	{
		name: "Electric Indigo",
		css: "linear-gradient(135deg, #3b82f6, #8b5cf6)",
		stops: ["#3b82f6", "#8b5cf6"],
	},
	{
		name: "Sunset Coral",
		css: "linear-gradient(135deg, #f97316, #ec4899)",
		stops: ["#f97316", "#ec4899"],
	},
	{
		name: "Slate Graphite",
		css: "linear-gradient(135deg, #0f172a, #334155)",
		stops: ["#0f172a", "#334155"],
	},
];

export const SOLID_COLORS: readonly string[] = [
	"#07131c",
	"#0891b2",
	"#06b6d4",
	"#22d3ee",
	"#ffffff",
	"#f4f4f6",
	"#0f172a",
	"#1e293b",
];

export function sameAppearance(a: StyleAppearance, b: StyleAppearance): boolean {
	return (
		a.wallpaper === b.wallpaper &&
		a.aspectRatio === b.aspectRatio &&
		a.frame === b.frame &&
		a.padding === b.padding &&
		a.borderRadius === b.borderRadius &&
		Math.abs(a.shadowIntensity - b.shadowIntensity) < 0.001 &&
		a.cursorHighlight === b.cursorHighlight &&
		Math.abs((a.spotlightIntensity ?? 0) - (b.spotlightIntensity ?? 0)) < 0.001 &&
		Boolean(a.cursorTrail) === Boolean(b.cursorTrail) &&
		Boolean(a.keystrokeHud) === Boolean(b.keystrokeHud) &&
		(a.keystrokePosition ?? "bottom-left") === (b.keystrokePosition ?? "bottom-left") &&
		(a.cameraSpring ?? "balanced") === (b.cameraSpring ?? "balanced")
	);
}
