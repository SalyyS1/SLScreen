import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
	AnnotationCommand,
	AnnotationVisibility,
	AppInfo,
	CaptureInventory,
	CursorSample,
	LitterboxExpiryId,
	PublishConfig,
	PublishedShareItem,
	PublishProviderId,
	StartRecordingRequest,
	StudioPreset,
	StudioProject,
	StyleAppearance,
	TeleprompterState,
} from "../types";
import { generateAutoZoomRegions, generateSmartPaceRegions } from "./compositor";
import { BUILT_IN_STUDIO_PRESETS, DEFAULT_APPEARANCE } from "./presets";

const SHARES_STORAGE_KEY = "slscreen-shares-v21";
const PUBLISH_CFG_STORAGE_KEY = "slscreen-publish-cfg-v21";

let cachedMediaServer: { port: number; token: string } | null = null;

interface WebCaptureSession {
	recorder: MediaRecorder;
	stream: MediaStream;
	extraStreams: MediaStream[];
	chunks: Blob[];
	startedAt: number;
	pausedAt: number | null;
	pausedTotalMs: number;
	samples: CursorSample[];
	width: number;
	height: number;
	title: string;
	cleanupListeners: () => void;
}

let activeWebCapture: WebCaptureSession | null = null;

function buildSubWindowUrl(hash: string): string {
	const basePath = window.location.pathname.endsWith("/")
		? window.location.pathname
		: window.location.pathname;
	return `${window.location.origin}${basePath}${hash}`;
}

async function probeVideoBlobMetadata(
	blobUrl: string,
): Promise<{ durationMs: number; width: number; height: number }> {
	return new Promise((resolve) => {
		const video = document.createElement("video");
		video.preload = "metadata";
		video.muted = true;
		video.src = blobUrl;
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			const dur =
				Number.isFinite(video.duration) && video.duration > 0.2
					? Math.round(video.duration * 1000)
					: 10_000;
			resolve({
				durationMs: dur,
				width: video.videoWidth || 1920,
				height: video.videoHeight || 1080,
			});
		};
		const timer = setTimeout(finish, 4000);
		video.addEventListener("loadedmetadata", finish, { once: true });
		video.addEventListener("error", finish, { once: true });
	});
}

export async function importBrowserVideoFile(file: File): Promise<StudioProject> {
	const blobUrl = URL.createObjectURL(file);
	const meta = await probeVideoBlobMetadata(blobUrl);
	const title = file.name.replace(/\.[^.]+$/, "") || "Imported Video";
	return normalizeProject({
		id: `web-import-${Date.now()}`,
		title,
		createdAt: new Date().toISOString(),
		videoPath: blobUrl,
		webcamPath: null,
		cursorPath: null,
		durationMs: meta.durationMs,
		width: meta.width,
		height: meta.height,
		trimStartMs: 0,
		trimEndMs: meta.durationMs,
		appearance: { ...DEFAULT_APPEARANCE },
		zoomRegions: [],
		speedRegions: [],
		captions: [],
		cursorSamples: [],
		keystrokes: [],
		overlays: [],
		chapters: [],
	});
}

export const DEFAULT_PUBLISH_CONFIG: PublishConfig = {
	defaultProvider: "catbox",
	litterboxExpiry: "24h",
	customEndpointUrl: "",
	customAuthHeader: "",
	customResponseJsonKey: "url",
};

export function isTauriRuntime(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function normalizeProject(p: StudioProject): StudioProject {
	return {
		...p,
		appearance: { ...DEFAULT_APPEARANCE, ...p.appearance },
		zoomRegions: p.zoomRegions ?? [],
		speedRegions: p.speedRegions ?? [],
		captions: p.captions ?? [],
		cursorSamples: p.cursorSamples ?? [],
		keystrokes: p.keystrokes ?? [],
		overlays: p.overlays ?? [],
		chapters: p.chapters ?? [],
	};
}

export function mediaFileUrl(filePath: string): string {
	if (!filePath) return "";
	if (
		filePath.startsWith("http://") ||
		filePath.startsWith("https://") ||
		filePath.startsWith("blob:")
	) {
		return filePath;
	}
	if (isTauriRuntime()) {
		if (cachedMediaServer) {
			return `http://127.0.0.1:${cachedMediaServer.port}/media?token=${cachedMediaServer.token}&path=${encodeURIComponent(filePath)}`;
		}
		return convertFileSrc(filePath);
	}
	return filePath;
}

export async function ensureMediaServerReady(): Promise<void> {
	if (!isTauriRuntime() || cachedMediaServer) return;
	await getAppInfo();
}

export async function getAppInfo(): Promise<AppInfo> {
	if (!isTauriRuntime()) {
		return {
			name: "SLScreen",
			version: "2.6.1",
			engine: "Web Studio (getDisplayMedia + WebCodecs)",
			hasNativeWgc: false,
			repository: "https://github.com/SalyyS1/SLScreen",
			license: "MIT",
		};
	}
	const info = await invoke<AppInfo>("get_app_info");
	if (info.mediaPort && info.mediaToken) {
		cachedMediaServer = { port: info.mediaPort, token: info.mediaToken };
	}
	return info;
}

export async function getCaptureInventory(): Promise<CaptureInventory> {
	if (!isTauriRuntime()) {
		return {
			displays: [
				{
					id: "display:1",
					sourceType: "display",
					name: "Display 1 - Primary (1920x1080 @ 60Hz)",
					displayId: 1,
					windowHandle: "",
					x: 0,
					y: 0,
					width: 1920,
					height: 1080,
					isPrimary: true,
					thumbnailDataUrl: "",
				},
			],
			windows: [
				{
					id: "window:studio",
					sourceType: "window",
					name: "VS Code - SLScreen Workspace",
					displayId: 1,
					windowHandle: "0x001A0F20",
					x: 80,
					y: 40,
					width: 1440,
					height: 900,
					isPrimary: false,
					thumbnailDataUrl: "",
				},
			],
			microphones: [{ id: "mic:default", name: "Studio USB Microphone" }],
		};
	}
	return invoke<CaptureInventory>("get_capture_inventory");
}

export async function startRecording(request: StartRecordingRequest): Promise<void> {
	if (!isTauriRuntime()) {
		if (activeWebCapture) {
			throw new Error("A browser recording session is already active.");
		}
		if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== "function") {
			throw new Error(
				"Browser screen capture requires HTTPS or localhost in Chrome/Edge, or install the SLScreen Windows app.",
			);
		}
		const displayStream = await navigator.mediaDevices.getDisplayMedia({
			video: { frameRate: { ideal: request.fps || 60, max: 60 } },
			audio: request.captureSystemAudio,
		});
		const extraStreams: MediaStream[] = [];
		const tracks: MediaStreamTrack[] = [...displayStream.getTracks()];

		if (request.captureMic && navigator.mediaDevices.getUserMedia) {
			try {
				const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
				extraStreams.push(micStream);
				for (const t of micStream.getAudioTracks()) tracks.push(t);
			} catch {
				// proceed without microphone if denied
			}
		}

		const mixed = new MediaStream(tracks);
		const mimeCandidates = [
			"video/webm;codecs=vp9,opus",
			"video/webm;codecs=vp8,opus",
			"video/webm",
			"video/mp4",
		];
		const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
		const recorder = mimeType ? new MediaRecorder(mixed, { mimeType }) : new MediaRecorder(mixed);
		const chunks: Blob[] = [];
		recorder.ondataavailable = (ev) => {
			if (ev.data && ev.data.size > 0) chunks.push(ev.data);
		};

		const videoTrack = displayStream.getVideoTracks()[0];
		const settings = videoTrack?.getSettings?.() ?? {};
		const width = Number(settings.width) || 1920;
		const height = Number(settings.height) || 1080;
		const samples: CursorSample[] = [];
		const startedAt = performance.now();

		const recordPointer = (e: PointerEvent, clicked: boolean) => {
			const session = activeWebCapture;
			if (!session || session.pausedAt !== null) return;
			const tMs = Math.max(
				0,
				Math.round(performance.now() - session.startedAt - session.pausedTotalMs),
			);
			const normX = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
			const normY = Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
			samples.push({
				tMs,
				x: Math.round(normX * width),
				y: Math.round(normY * height),
				normX,
				normY,
				clicked,
			});
		};
		const onMove = (e: PointerEvent) => recordPointer(e, false);
		const onDown = (e: PointerEvent) => recordPointer(e, true);
		window.addEventListener("pointermove", onMove, { passive: true });
		window.addEventListener("pointerdown", onDown, { passive: true });

		activeWebCapture = {
			recorder,
			stream: displayStream,
			extraStreams,
			chunks,
			startedAt,
			pausedAt: null,
			pausedTotalMs: 0,
			samples,
			width,
			height,
			title: `Browser Capture ${new Date().toLocaleTimeString()}`,
			cleanupListeners: () => {
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerdown", onDown);
			},
		};
		recorder.start(250);
		return;
	}
	return invoke<void>("start_recording", { request });
}

export async function pauseRecording(): Promise<void> {
	if (!isTauriRuntime()) {
		if (activeWebCapture && activeWebCapture.recorder.state === "recording") {
			activeWebCapture.recorder.pause();
			activeWebCapture.pausedAt = performance.now();
		}
		return;
	}
	return invoke<void>("pause_recording");
}

export async function resumeRecording(): Promise<void> {
	if (!isTauriRuntime()) {
		if (activeWebCapture && activeWebCapture.recorder.state === "paused") {
			if (activeWebCapture.pausedAt !== null) {
				activeWebCapture.pausedTotalMs += performance.now() - activeWebCapture.pausedAt;
				activeWebCapture.pausedAt = null;
			}
			activeWebCapture.recorder.resume();
		}
		return;
	}
	return invoke<void>("resume_recording");
}

export async function stopRecording(): Promise<StudioProject> {
	if (!isTauriRuntime()) {
		const session = activeWebCapture;
		if (!session) {
			throw new Error("No active browser recording session.");
		}
		activeWebCapture = null;
		session.cleanupListeners();

		await new Promise<void>((resolve) => {
			if (session.recorder.state === "inactive") {
				resolve();
				return;
			}
			session.recorder.addEventListener("stop", () => resolve(), { once: true });
			session.recorder.stop();
		});

		for (const t of session.stream.getTracks()) t.stop();
		for (const extra of session.extraStreams) {
			for (const t of extra.getTracks()) t.stop();
		}

		const elapsedMs = Math.max(
			1000,
			Math.round(performance.now() - session.startedAt - session.pausedTotalMs),
		);
		const blob = new Blob(session.chunks, {
			type: session.recorder.mimeType || "video/webm",
		});
		const blobUrl = URL.createObjectURL(blob);
		const meta = await probeVideoBlobMetadata(blobUrl);
		const durationMs = Math.max(elapsedMs, meta.durationMs);
		const zooms = generateAutoZoomRegions(session.samples, durationMs);
		return normalizeProject({
			id: `web-take-${Date.now()}`,
			title: session.title,
			createdAt: new Date().toISOString(),
			videoPath: blobUrl,
			webcamPath: null,
			cursorPath: null,
			durationMs,
			width: meta.width || session.width,
			height: meta.height || session.height,
			trimStartMs: 0,
			trimEndMs: durationMs,
			appearance: { ...DEFAULT_APPEARANCE },
			zoomRegions: zooms,
			speedRegions: [],
			captions: [],
			cursorSamples: session.samples,
			keystrokes: [],
			overlays: [],
			chapters: [],
		});
	}
	const p = await invoke<StudioProject>("stop_recording");
	return normalizeProject(p);
}

export async function listProjects(): Promise<StudioProject[]> {
	if (!isTauriRuntime()) {
		try {
			const raw = localStorage.getItem("slscreen-web-projects");
			if (raw) {
				const parsed = JSON.parse(raw) as StudioProject[];
				return parsed.map(normalizeProject);
			}
		} catch {
			// ignore storage errors
		}
		return [];
	}
	await ensureMediaServerReady();
	const rows = await invoke<StudioProject[]>("list_projects");
	return rows.map(normalizeProject);
}

export async function recoverRecordings(): Promise<StudioProject[]> {
	if (!isTauriRuntime()) {
		return listProjects();
	}
	await ensureMediaServerReady();
	const rows = await invoke<StudioProject[]>("recover_recordings");
	return rows.map(normalizeProject);
}

export async function openRecordingsFolder(): Promise<void> {
	if (!isTauriRuntime()) return;
	return invoke<void>("open_recordings_folder");
}

export async function saveProject(project: StudioProject): Promise<StudioProject> {
	if (!isTauriRuntime()) return project;
	return invoke<StudioProject>("save_project", { project });
}

export async function removeProject(id: string): Promise<boolean> {
	if (!isTauriRuntime()) return true;
	return invoke<boolean>("remove_project", { id });
}

export async function regenerateAutoZoom(project: StudioProject): Promise<StudioProject> {
	if (!isTauriRuntime()) {
		const regions = generateAutoZoomRegions(project.cursorSamples, project.durationMs);
		return { ...project, zoomRegions: regions };
	}
	const updated = await invoke<StudioProject>("regenerate_auto_zoom", { project });
	return normalizeProject(updated);
}

export async function autoPaceIdleGaps(project: StudioProject): Promise<StudioProject> {
	if (!isTauriRuntime()) {
		const regions = generateSmartPaceRegions(
			project.cursorSamples,
			project.zoomRegions,
			project.durationMs,
		);
		return { ...project, speedRegions: regions };
	}
	const updated = await invoke<StudioProject>("auto_pace_idle_gaps", { project });
	return normalizeProject(updated);
}

export async function pickAndImportVideo(): Promise<StudioProject | null> {
	if (!isTauriRuntime()) {
		return new Promise((resolve) => {
			const input = document.createElement("input");
			input.type = "file";
			input.accept = "video/mp4,video/webm,video/quicktime,video/x-matroska,video/*";
			input.onchange = async () => {
				const file = input.files?.[0];
				if (!file) {
					resolve(null);
					return;
				}
				resolve(await importBrowserVideoFile(file));
			};
			input.click();
		});
	}
	const selected = await openDialog({
		multiple: false,
		filters: [{ name: "Video", extensions: ["mp4", "webm", "mkv", "mov"] }],
	});
	if (!selected || Array.isArray(selected)) return null;
	const imported = await invoke<StudioProject>("import_video_project", {
		videoPath: selected,
		durationMs: null,
		width: null,
		height: null,
	});
	return normalizeProject(imported);
}

export async function listStylePresets(): Promise<StudioPreset[]> {
	if (!isTauriRuntime()) return [...BUILT_IN_STUDIO_PRESETS];
	return invoke<StudioPreset[]>("list_style_presets");
}

export async function createStylePreset(
	name: string,
	appearance: StyleAppearance,
): Promise<StudioPreset> {
	if (!isTauriRuntime()) {
		return {
			id: `user:${Date.now()}`,
			name,
			badge: appearance.aspectRatio,
			builtIn: false,
			appearance,
		};
	}
	return invoke<StudioPreset>("create_style_preset", { name, appearance });
}

export async function deleteStylePreset(id: string): Promise<boolean> {
	if (!isTauriRuntime()) return true;
	return invoke<boolean>("delete_style_preset", { id });
}

export async function toggleTeleprompterWindow(): Promise<boolean> {
	if (!isTauriRuntime()) {
		window.open(buildSubWindowUrl("#teleprompter"), "_blank", "width=540,height=420");
		return true;
	}
	return invoke<boolean>("toggle_teleprompter_window");
}

export async function isRecordingNow(): Promise<boolean> {
	if (!isTauriRuntime()) return activeWebCapture !== null;
	return invoke<boolean>("is_recording");
}

export async function openHudMode(hideMain = true): Promise<void> {
	if (!isTauriRuntime()) {
		window.open(buildSubWindowUrl("#hud"), "_blank", "width=700,height=140");
		return;
	}
	return invoke<void>("open_hud_mode", { hideMain });
}

export async function exitHudMode(closeHud = true): Promise<void> {
	if (!isTauriRuntime()) return;
	return invoke<void>("exit_hud_mode", { closeHud });
}

export async function toggleAnnotationMode(): Promise<boolean> {
	if (!isTauriRuntime()) {
		window.open(buildSubWindowUrl("#annotation"), "_blank", "width=1200,height=720");
		return true;
	}
	return invoke<boolean>("toggle_annotation_mode");
}

export async function setAnnotationClickThrough(passthrough: boolean): Promise<boolean> {
	if (!isTauriRuntime()) return passthrough;
	return invoke<boolean>("set_annotation_click_through", { passthrough });
}

export async function closeAnnotationMode(): Promise<void> {
	if (!isTauriRuntime()) return;
	return invoke<void>("close_annotation_mode");
}

export async function createSampleVideoPath(): Promise<string> {
	if (!isTauriRuntime()) return "";
	return invoke<string>("create_sample_video_path");
}

export async function emitAnnotationCommand(command: AnnotationCommand): Promise<void> {
	if (!isTauriRuntime()) return;
	await emit("annotation-command", command);
}

export async function listenAnnotationCommand(
	cb: (cmd: AnnotationCommand) => void,
): Promise<UnlistenFn> {
	if (!isTauriRuntime()) return () => {};
	return listen<AnnotationCommand>("annotation-command", (ev) => cb(ev.payload));
}

export async function listenAnnotationVisibility(
	cb: (state: AnnotationVisibility) => void,
): Promise<UnlistenFn> {
	if (!isTauriRuntime()) return () => {};
	return listen<AnnotationVisibility>("annotation-visibility", (ev) => cb(ev.payload));
}

export async function listenProjectReady(
	cb: (project: StudioProject) => void,
): Promise<UnlistenFn> {
	if (!isTauriRuntime()) return () => {};
	return listen<StudioProject>("project-ready", (ev) => cb(normalizeProject(ev.payload)));
}

export async function listenQuickRecordTrigger(cb: () => void): Promise<UnlistenFn> {
	if (!isTauriRuntime()) return () => {};
	return listen("hud-quick-record", () => cb());
}

export async function setCaptureExcluded(excluded: boolean): Promise<boolean> {
	if (!isTauriRuntime()) return true;
	return invoke<boolean>("set_capture_excluded", { excluded });
}

export async function loadTeleprompterState(): Promise<TeleprompterState> {
	if (!isTauriRuntime()) {
		try {
			const raw = localStorage.getItem("slscreen-teleprompter");
			if (raw) return JSON.parse(raw) as TeleprompterState;
		} catch {
			// fallback default
		}
		return { notesHtml: "", speed: 40, fontSize: 18, mirrored: false };
	}
	return invoke<TeleprompterState>("load_teleprompter");
}

export async function saveTeleprompterState(state: TeleprompterState): Promise<void> {
	if (!isTauriRuntime()) {
		try {
			localStorage.setItem("slscreen-teleprompter", JSON.stringify(state));
		} catch {
			// ignore
		}
		return;
	}
	return invoke<void>("save_teleprompter", { state });
}

export async function getPublishConfig(): Promise<PublishConfig> {
	if (!isTauriRuntime()) {
		try {
			const raw = localStorage.getItem(PUBLISH_CFG_STORAGE_KEY);
			if (raw) return { ...DEFAULT_PUBLISH_CONFIG, ...(JSON.parse(raw) as Partial<PublishConfig>) };
		} catch {
			// ignore
		}
		return { ...DEFAULT_PUBLISH_CONFIG };
	}
	return invoke<PublishConfig>("get_publish_config");
}

export async function savePublishConfig(config: PublishConfig): Promise<void> {
	if (!isTauriRuntime()) {
		try {
			localStorage.setItem(PUBLISH_CFG_STORAGE_KEY, JSON.stringify(config));
		} catch {
			// ignore
		}
		return;
	}
	return invoke<void>("save_publish_config_cmd", { config });
}

export async function listPublishedShares(): Promise<PublishedShareItem[]> {
	if (!isTauriRuntime()) {
		try {
			const raw = localStorage.getItem(SHARES_STORAGE_KEY);
			if (raw) return JSON.parse(raw) as PublishedShareItem[];
		} catch {
			// ignore
		}
		return [];
	}
	return invoke<PublishedShareItem[]>("list_published_shares");
}

export async function deletePublishedShare(id: string): Promise<boolean> {
	if (!isTauriRuntime()) {
		const next = (await listPublishedShares()).filter((s) => s.id !== id);
		try {
			localStorage.setItem(SHARES_STORAGE_KEY, JSON.stringify(next));
		} catch {
			// ignore
		}
		return true;
	}
	return invoke<boolean>("delete_published_share", { id });
}

export async function createTempPublishPath(ext: "mp4" | "gif"): Promise<string> {
	if (!isTauriRuntime()) return `slscreen-publish.${ext}`;
	return invoke<string>("create_temp_publish_path", { ext });
}

export async function publishMediaFile(
	filePath: string,
	title: string,
	provider: PublishProviderId,
	litterboxExpiry: LitterboxExpiryId,
	cleanupAfter = false,
	previewSizeBytes = 2_480_000,
): Promise<PublishedShareItem> {
	if (!isTauriRuntime()) {
		await new Promise((r) => setTimeout(r, 420));
		const isGif = filePath.toLowerCase().endsWith(".gif");
		const ext = isGif ? "gif" : "mp4";
		const slug = Math.random().toString(36).slice(2, 8);
		const url =
			provider === "litterbox"
				? `https://litter.catbox.moe/${slug}.${ext}`
				: provider === "0x0"
					? `https://0x0.st/${slug}.${ext}`
					: `https://files.catbox.moe/${slug}.${ext}`;
		const item: PublishedShareItem = {
			id: `share-${Date.now()}`,
			title: title.trim() || "SLScreen Demo",
			publicUrl: url,
			provider,
			expiresLabel: provider === "litterbox" ? litterboxExpiry : "Permanent",
			markdownSnippet: isGif ? `![${title}](${url})` : `[${title}](${url})`,
			sizeBytes: previewSizeBytes,
			createdAt: new Date().toISOString(),
		};
		const prev = await listPublishedShares();
		try {
			localStorage.setItem(SHARES_STORAGE_KEY, JSON.stringify([item, ...prev].slice(0, 50)));
		} catch {
			// ignore
		}
		return item;
	}
	return invoke<PublishedShareItem>("publish_media_file", {
		filePath,
		title,
		provider,
		litterboxExpiry,
		cleanupAfter,
	});
}

export async function openExternalUrl(url: string): Promise<void> {
	if (!isTauriRuntime()) {
		window.open(url, "_blank", "noopener,noreferrer");
		return;
	}
	await openUrl(url);
}

export async function pickExportSavePath(
	suggestedName: string,
	ext: "mp4" | "gif",
): Promise<string | null> {
	if (!isTauriRuntime()) return suggestedName;
	const chosen = await saveDialog({
		defaultPath: suggestedName,
		filters: [
			{
				name: ext === "gif" ? "Animated GIF" : "MP4 Video",
				extensions: [ext],
			},
		],
	});
	return chosen ?? null;
}

export async function exportBegin(outputPath: string): Promise<string> {
	return invoke<string>("export_begin", { outputPath });
}

export async function exportChunk(exportId: string, chunkBase64: string): Promise<number> {
	return invoke<number>("export_chunk", { exportId, chunkBase64 });
}

export async function exportWriteAt(
	exportId: string,
	position: number,
	chunkBase64: string,
): Promise<number> {
	return invoke<number>("export_write_at", { exportId, position, chunkBase64 });
}

export async function exportFinish(exportId: string): Promise<string> {
	return invoke<string>("export_finish", { exportId });
}

export async function exportAbort(exportId: string): Promise<void> {
	return invoke<void>("export_abort", { exportId });
}

export async function openInFolder(path: string): Promise<void> {
	if (!isTauriRuntime()) return;
	return invoke<void>("open_in_folder", { path });
}

export async function listenRecordingStatus(
	cb: (payload: {
		state: string;
		elapsedMs: number;
		message?: string | null;
		step?: string | null;
		percent?: number | null;
	}) => void,
): Promise<UnlistenFn> {
	if (!isTauriRuntime()) {
		return () => {};
	}
	return listen<{
		state: string;
		elapsedMs: number;
		message?: string | null;
		step?: string | null;
		percent?: number | null;
	}>("recording-status", (event) => cb(event.payload));
}
