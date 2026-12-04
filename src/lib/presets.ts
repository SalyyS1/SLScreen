import type { StudioPreset, StyleAppearance } from "../types";

export const DEFAULT_APPEARANCE: StyleAppearance = {
	wallpaper: "#132a34",
	aspectRatio: "16:9",
	frame: "macos-dark",
	padding: 46,
	borderRadius: 16,
	shadowIntensity: 0.65,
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
		name: "Soft Aqua Studio",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "#132a34",
			aspectRatio: "16:9",
			frame: "macos-dark",
			padding: 46,
			borderRadius: 16,
			shadowIntensity: 0.65,
			cursorTrail: true,
		},
	},
	{
		id: "studio:reels-vertical",
		name: "Reels / Shorts Aqua",
		badge: "9:16",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "#173440",
			aspectRatio: "9:16",
			frame: "none",
			padding: 28,
			borderRadius: 18,
			shadowIntensity: 0.58,
			spotlightIntensity: 0.28,
			cursorTrail: true,
		},
	},
	{
		id: "studio:white-bento",
		name: "Minimal Mist Light",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "#eaf2f5",
			aspectRatio: "16:9",
			frame: "macos-light",
			padding: 52,
			borderRadius: 14,
			shadowIntensity: 0.35,
		},
	},
	{
		id: "studio:midnight-cinema",
		name: "Deep Slate Aqua",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "#0b1418",
			aspectRatio: "16:9",
			frame: "none",
			padding: 56,
			borderRadius: 14,
			shadowIntensity: 0.72,
		},
	},
	{
		id: "studio:raw-tutorial",
		name: "Raw Fullscreen Tutorial",
		badge: "16:9",
		builtIn: true,
		appearance: {
			...DEFAULT_APPEARANCE,
			wallpaper: "#080f12",
			aspectRatio: "16:9",
			frame: "none",
			padding: 0,
			borderRadius: 0,
			shadowIntensity: 0,
		},
	},
];

export const STUDIO_GRADIENTS: readonly { name: string; css: string; stops: [string, string] }[] = [
	{ name: "Deep Slate Aqua", css: "#0b1418", stops: ["#0b1418", "#0b1418"] },
	{ name: "Abyssal Teal", css: "#102028", stops: ["#102028", "#102028"] },
	{ name: "Soft Petrol", css: "#132a34", stops: ["#132a34", "#132a34"] },
	{ name: "Calm Sea", css: "#1b3a47", stops: ["#1b3a47", "#1b3a47"] },
	{ name: "Muted Aqua", css: "#275261", stops: ["#275261", "#275261"] },
	{ name: "Dusty Cyan", css: "#366c7d", stops: ["#366c7d", "#366c7d"] },
	{ name: "Pale Ice", css: "#dcebef", stops: ["#dcebef", "#dcebef"] },
	{ name: "Soft Mist", css: "#eef4f6", stops: ["#eef4f6", "#eef4f6"] },
];

export const SOLID_COLORS: readonly string[] = [
	"#080f12",
	"#13242c",
	"#1f3b47",
	"#3ba7ba",
	"#7fb8c6",
	"#cbdce2",
	"#f3f8fa",
	"#ffffff",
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
