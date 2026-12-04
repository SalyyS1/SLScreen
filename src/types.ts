export type AspectRatioId = "16:9" | "9:16" | "1:1" | "4:3";
export type FrameStyleId = "none" | "macos-dark" | "macos-light" | "win11-dark";
export type KeystrokePositionId = "bottom-left" | "bottom-right" | "top-center";
export type CameraSpringId = "gentle" | "balanced" | "snappy";
export type OverlayKind = "blur" | "callout" | "arrow" | "highlight" | "note";
export type AnnotationToolId = "pen" | "highlighter" | "arrow" | "rect" | "step" | "note" | "laser";

export interface AnnotationCommand {
	type: "tool" | "color" | "width" | "undo" | "redo" | "clear";
	tool?: AnnotationToolId;
	color?: string;
	width?: number;
}

export interface AnnotationVisibility {
	open: boolean;
	passthrough: boolean;
}
export type PublishProviderId = "catbox" | "litterbox" | "0x0" | "custom";
export type LitterboxExpiryId = "1h" | "12h" | "24h" | "72h";

export interface CaptureBounds {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface CaptureSource {
	id: string;
	sourceType: "display" | "window";
	name: string;
	displayId: number;
	windowHandle: string;
	x: number;
	y: number;
	width: number;
	height: number;
	isPrimary: boolean;
	thumbnailDataUrl: string;
}

export interface MediaDeviceInfoItem {
	id: string;
	name: string;
}

export interface CaptureInventory {
	displays: CaptureSource[];
	windows: CaptureSource[];
	microphones: MediaDeviceInfoItem[];
}

export interface StyleAppearance {
	wallpaper: string;
	aspectRatio: AspectRatioId;
	frame: FrameStyleId;
	padding: number;
	borderRadius: number;
	shadowIntensity: number;
	cursorScale: number;
	cursorHighlight: boolean;
	webcamPip: boolean;
	webcamRoundness: number;
	webcamAnchor: string;
	webcamMirror: boolean;
	spotlightIntensity: number;
	cursorTrail: boolean;
	keystrokeHud: boolean;
	keystrokePosition: KeystrokePositionId;
	cameraSpring: CameraSpringId;
}

export interface StudioPreset {
	id: string;
	name: string;
	badge: string;
	builtIn: boolean;
	appearance: StyleAppearance;
}

export interface CursorSample {
	tMs: number;
	x: number;
	y: number;
	normX: number;
	normY: number;
	clicked: boolean;
}

export interface ZoomRegion {
	id: string;
	startMs: number;
	endMs: number;
	zoom: number;
	focusX: number;
	focusY: number;
	followCursor?: boolean;
}

export interface SpeedRegion {
	id: string;
	startMs: number;
	endMs: number;
	rate: number;
}

export interface CaptionCue {
	id: string;
	startMs: number;
	endMs: number;
	text: string;
}

export interface KeystrokeEvent {
	id: string;
	startMs: number;
	endMs: number;
	keys: string;
}

export interface OverlayRegion {
	id: string;
	kind: OverlayKind;
	startMs: number;
	endMs: number;
	x: number;
	y: number;
	w: number;
	h: number;
	label: string;
	color?: string;
}

export interface ChapterMarker {
	id: string;
	tMs: number;
	title: string;
}

export interface StudioProject {
	id: string;
	title: string;
	createdAt: string;
	videoPath: string;
	webcamPath: string | null;
	cursorPath: string | null;
	durationMs: number;
	width: number;
	height: number;
	trimStartMs: number;
	trimEndMs: number;
	appearance: StyleAppearance;
	zoomRegions: ZoomRegion[];
	speedRegions: SpeedRegion[];
	captions: CaptionCue[];
	cursorSamples: CursorSample[];
	keystrokes: KeystrokeEvent[];
	overlays: OverlayRegion[];
	chapters: ChapterMarker[];
}

export interface PublishConfig {
	defaultProvider: PublishProviderId;
	litterboxExpiry: LitterboxExpiryId;
	customEndpointUrl: string;
	customAuthHeader: string;
	customResponseJsonKey: string;
}

export interface PublishedShareItem {
	id: string;
	title: string;
	publicUrl: string;
	provider: string;
	expiresLabel: string;
	markdownSnippet: string;
	sizeBytes: number;
	createdAt: string;
}

export interface TeleprompterState {
	notesHtml: string;
	speed: number;
	fontSize: number;
	mirrored: boolean;
}

export interface StartRecordingRequest {
	sourceType: "display" | "window";
	sourceId: string;
	sourceName: string;
	displayId: number;
	windowHandle: string;
	bounds: CaptureBounds;
	fps: number;
	captureSystemAudio: boolean;
	captureMic: boolean;
	microphoneDeviceName: string;
	captureCursor: boolean;
	captureKeystrokes: boolean;
	webcamEnabled: boolean;
	webcamDeviceName: string;
	hideDesktopIcons: boolean;
	preferSoftwareEncoder: boolean;
}

export interface FinalizingProgress {
	step: string;
	percent: number;
	elapsedSec: number;
}

export interface AppInfo {
	name: string;
	version: string;
	engine: string;
	hasNativeWgc: boolean;
	repository: string;
	license: string;
	mediaPort?: number;
	mediaToken?: string;
	recordingsDir?: string;
}
