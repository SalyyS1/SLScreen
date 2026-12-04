import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import type {
	AppInfo,
	CaptureInventory,
	StartRecordingRequest,
	StudioPreset,
	StudioProject,
	StyleAppearance,
	TeleprompterState,
} from "../types";
import { BUILT_IN_STUDIO_PRESETS } from "./presets";

export function isTauriRuntime(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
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
	return isTauriRuntime() ? convertFileSrc(filePath) : filePath;
}

export async function getAppInfo(): Promise<AppInfo> {
	if (!isTauriRuntime()) {
		return {
			name: "SLScreen",
			version: "2.0.0",
			engine: "Rust + Tauri v2 + Windows Graphics Capture",
			hasNativeWgc: false,
			repository: "https://github.com/SalyyS1/SLScreen",
			license: "MIT",
		};
	}
	return invoke<AppInfo>("get_app_info");
}

export async function getCaptureInventory(): Promise<CaptureInventory> {
	if (!isTauriRuntime()) {
		return {
			displays: [
				{
					id: "display:1",
					sourceType: "display",
					name: "Display 1 - Primary (1920x1080)",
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
			windows: [],
			microphones: [],
		};
	}
	return invoke<CaptureInventory>("get_capture_inventory");
}

export async function startRecording(request: StartRecordingRequest): Promise<void> {
	if (!isTauriRuntime()) {
		throw new Error("Native Windows Graphics Capture requires the SLScreen desktop app.");
	}
	return invoke<void>("start_recording", { request });
}

export async function pauseRecording(): Promise<void> {
	if (!isTauriRuntime()) return;
	return invoke<void>("pause_recording");
}

export async function resumeRecording(): Promise<void> {
	if (!isTauriRuntime()) return;
	return invoke<void>("resume_recording");
}

export async function stopRecording(): Promise<StudioProject> {
	if (!isTauriRuntime()) {
		throw new Error("No active native recording session.");
	}
	return invoke<StudioProject>("stop_recording");
}

export async function listProjects(): Promise<StudioProject[]> {
	if (!isTauriRuntime()) return [];
	return invoke<StudioProject[]>("list_projects");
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
	if (!isTauriRuntime()) return project;
	return invoke<StudioProject>("regenerate_auto_zoom", { project });
}

export async function pickAndImportVideo(): Promise<StudioProject | null> {
	if (!isTauriRuntime()) return null;
	const selected = await openDialog({
		multiple: false,
		filters: [{ name: "Video", extensions: ["mp4", "webm", "mkv", "mov"] }],
	});
	if (!selected || Array.isArray(selected)) return null;
	return invoke<StudioProject>("import_video_project", {
		videoPath: selected,
		durationMs: null,
		width: null,
		height: null,
	});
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
	if (!isTauriRuntime()) return false;
	return invoke<boolean>("toggle_teleprompter_window");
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
	cb: (payload: { state: string; elapsedMs: number; message?: string | null }) => void,
): Promise<UnlistenFn> {
	if (!isTauriRuntime()) {
		return () => {};
	}
	return listen<{ state: string; elapsedMs: number; message?: string | null }>(
		"recording-status",
		(event) => cb(event.payload),
	);
}
