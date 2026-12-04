import { Film, Globe, Minimize2, Moon, PenTool, Sun, Video } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AnnotationOverlayWindow } from "./components/AnnotationOverlayWindow";
import { CaptureView } from "./components/CaptureView";
import { CompactHudWindow } from "./components/CompactHudWindow";
import { StudioEditorView } from "./components/StudioEditorView";
import { TeleprompterWindow } from "./components/TeleprompterWindow";
import { detectDefaultLocale, type Locale, STRINGS, type StringKey } from "./i18n/strings";
import { createSampleDemoProject } from "./lib/demoSample";
import { BUILT_IN_STUDIO_PRESETS } from "./lib/presets";
import {
	autoPaceIdleGaps,
	createStylePreset,
	deleteStylePreset,
	getAppInfo,
	getCaptureInventory,
	importBrowserVideoFile,
	isTauriRuntime,
	listenProjectReady,
	listenRecordingStatus,
	listProjects,
	listStylePresets,
	openHudMode,
	openRecordingsFolder,
	pauseRecording,
	pickAndImportVideo,
	recoverRecordings,
	regenerateAutoZoom,
	removeProject,
	resumeRecording,
	saveProject,
	startRecording,
	stopRecording,
	toggleAnnotationMode,
	toggleTeleprompterWindow,
} from "./lib/tauriBridge";
import type {
	AppInfo,
	CaptureInventory,
	FinalizingProgress,
	StartRecordingRequest,
	StudioPreset,
	StudioProject,
	StyleAppearance,
} from "./types";

export function App() {
	const hash = typeof window !== "undefined" ? window.location.hash : "";
	const isTeleprompter = hash === "#teleprompter";
	const isHud = hash === "#hud";
	const isAnnotation = hash === "#annotation";
	const isSubWindow = isTeleprompter || isHud || isAnnotation;

	const [locale, setLocale] = useState<Locale>(detectDefaultLocale);
	const [theme, setTheme] = useState<"light" | "dark">(() => {
		try {
			return localStorage.getItem("slscreen-theme") === "light" ? "light" : "dark";
		} catch {
			return "dark";
		}
	});
	const [tab, setTab] = useState<"capture" | "editor">("capture");
	const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
	const [inventory, setInventory] = useState<CaptureInventory>({
		displays: [],
		windows: [],
		microphones: [],
	});
	const [projects, setProjects] = useState<StudioProject[]>([]);
	const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
	const [presets, setPresets] = useState<StudioPreset[]>([...BUILT_IN_STUDIO_PRESETS]);
	const [recordingState, setRecordingState] = useState<
		"idle" | "countdown" | "recording" | "paused" | "finalizing"
	>("idle");
	const [finalizingProgress, setFinalizingProgress] = useState<FinalizingProgress | null>(null);
	const [countdownSec, setCountdownSec] = useState(3);
	const [elapsedMs, setElapsedMs] = useState(0);
	const [errorText, setErrorText] = useState<string | null>(null);
	const [sampleBusy, setSampleBusy] = useState(false);

	const t = useCallback((key: StringKey) => STRINGS[locale][key], [locale]);

	useEffect(() => {
		document.documentElement.setAttribute("data-theme", theme);
		try {
			localStorage.setItem("slscreen-theme", theme);
		} catch {
			// ignore
		}
	}, [theme]);

	useEffect(() => {
		try {
			localStorage.setItem("slscreen-locale", locale);
		} catch {
			// ignore
		}
	}, [locale]);

	useEffect(() => {
		const onStorage = (ev: StorageEvent) => {
			if (ev.key === "slscreen-locale" && (ev.newValue === "en" || ev.newValue === "vi")) {
				setLocale(ev.newValue);
			} else if (
				ev.key === "slscreen-theme" &&
				(ev.newValue === "light" || ev.newValue === "dark")
			) {
				setTheme(ev.newValue);
			}
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, []);

	const refreshAll = useCallback(async () => {
		const [info, inv, projs, loadedPresets] = await Promise.all([
			getAppInfo(),
			getCaptureInventory(),
			listProjects(),
			listStylePresets(),
		]);
		setAppInfo(info);
		setInventory(inv);
		setProjects(projs);
		setPresets(loadedPresets);
	}, []);

	useEffect(() => {
		if (isSubWindow) return;
		void refreshAll();
		let unlistenStatus: (() => void) | null = null;
		let unlistenReady: (() => void) | null = null;
		void listenRecordingStatus((ev) => {
			if (ev.state === "recording") {
				setRecordingState("recording");
				setFinalizingProgress(null);
				if (ev.elapsedMs > 0) setElapsedMs(ev.elapsedMs);
			} else if (ev.state === "paused") {
				setRecordingState("paused");
				if (ev.elapsedMs > 0) setElapsedMs(ev.elapsedMs);
			} else if (ev.state === "finalizing") {
				setRecordingState("finalizing");
				setFinalizingProgress((prev) => ({
					step: ev.step ?? prev?.step ?? "writing-mp4-index",
					percent: Math.max(prev?.percent ?? 0, ev.percent ?? prev?.percent ?? 15),
					elapsedSec: prev?.elapsedSec ?? 0,
				}));
			} else if (ev.state === "stopped") {
				setRecordingState("idle");
				setFinalizingProgress(null);
			} else if (ev.state === "warning" && ev.message) {
				setErrorText(ev.message);
			}
		}).then((fn) => {
			unlistenStatus = fn;
		});
		void listenProjectReady((project) => {
			setRecordingState("idle");
			setFinalizingProgress(null);
			setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
			setActiveProject(project);
			setTab("editor");
		}).then((fn) => {
			unlistenReady = fn;
		});
		return () => {
			unlistenStatus?.();
			unlistenReady?.();
		};
	}, [isSubWindow, refreshAll]);

	useEffect(() => {
		if (recordingState !== "recording") return;
		const id = setInterval(() => setElapsedMs((prev) => prev + 250), 250);
		return () => clearInterval(id);
	}, [recordingState]);

	useEffect(() => {
		if (recordingState !== "finalizing") return;
		const id = setInterval(() => {
			setFinalizingProgress((prev) =>
				prev
					? {
							...prev,
							elapsedSec: prev.elapsedSec + 1,
							percent: prev.percent < 88 ? Math.min(88, prev.percent + 1) : prev.percent,
						}
					: { step: "writing-mp4-index", percent: 12, elapsedSec: 1 },
			);
		}, 1000);
		return () => clearInterval(id);
	}, [recordingState]);

	if (isTeleprompter) {
		return <TeleprompterWindow t={t} />;
	}
	if (isHud) {
		return <CompactHudWindow t={t} />;
	}
	if (isAnnotation) {
		return <AnnotationOverlayWindow t={t} />;
	}

	const handleStartRecording = async (req: StartRecordingRequest, countdown: boolean) => {
		setErrorText(null);
		setElapsedMs(0);
		if (countdown) {
			setRecordingState("countdown");
			for (let sec = 3; sec >= 1; sec--) {
				setCountdownSec(sec);
				await new Promise((r) => setTimeout(r, 900));
			}
		}
		try {
			await startRecording(req);
			setRecordingState("recording");
		} catch (err) {
			setRecordingState("idle");
			setErrorText(err instanceof Error ? err.message : String(err));
		}
	};

	const handleStopRecording = async () => {
		setErrorText(null);
		setRecordingState("finalizing");
		setFinalizingProgress({ step: "stopping-capture", percent: 8, elapsedSec: 0 });
		try {
			const project = await stopRecording();
			setFinalizingProgress({ step: "importing-studio", percent: 100, elapsedSec: 0 });
			setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
			setActiveProject(project);
			setRecordingState("idle");
			setFinalizingProgress(null);
			setTab("editor");
		} catch (err) {
			setRecordingState("idle");
			setFinalizingProgress(null);
			setErrorText(err instanceof Error ? err.message : String(err));
		}
	};

	const handleRecoverRecordings = async () => {
		setErrorText(null);
		try {
			const rows = await recoverRecordings();
			setProjects(rows);
		} catch (err) {
			setErrorText(err instanceof Error ? err.message : String(err));
		}
	};

	const handleUpdateProject = (next: StudioProject) => {
		setActiveProject(next);
		setProjects((prev) => prev.map((p) => (p.id === next.id ? next : p)));
		if (!next.videoPath.startsWith("blob:")) {
			void saveProject(next);
		}
	};

	const handleImportVideo = async () => {
		setErrorText(null);
		try {
			const imported = await pickAndImportVideo();
			if (imported) {
				setProjects((prev) => [imported, ...prev]);
				setActiveProject(imported);
				setTab("editor");
			}
		} catch (err) {
			setErrorText(err instanceof Error ? err.message : String(err));
		}
	};

	const handleDropVideoFile = async (file: File) => {
		setErrorText(null);
		try {
			const imported = await importBrowserVideoFile(file);
			setProjects((prev) => [imported, ...prev]);
			setActiveProject(imported);
			setTab("editor");
		} catch (err) {
			setErrorText(err instanceof Error ? err.message : String(err));
		}
	};

	const handleAutoZoom = async () => {
		if (!activeProject) return;
		const next = await regenerateAutoZoom(activeProject);
		handleUpdateProject(next);
	};

	const handleAutoPace = async () => {
		if (!activeProject) return;
		const next = await autoPaceIdleGaps(activeProject);
		handleUpdateProject(next);
	};

	const handleLoadSampleDemo = async () => {
		setErrorText(null);
		setSampleBusy(true);
		try {
			const sample = await createSampleDemoProject(locale);
			setProjects((prev) => [sample, ...prev.filter((p) => !p.id.startsWith("sample-"))]);
			setActiveProject(sample);
			setTab("editor");
		} catch (err) {
			setErrorText(err instanceof Error ? err.message : String(err));
		} finally {
			setSampleBusy(false);
		}
	};

	const handleCreatePreset = async (name: string, appearance: StyleAppearance) => {
		const created = await createStylePreset(name, appearance);
		setPresets((prev) => [...prev, created]);
	};

	const handleDeletePreset = async (id: string) => {
		await deleteStylePreset(id);
		setPresets((prev) => prev.filter((p) => p.id !== id));
	};

	return (
		<div className="app-shell">
			<header className="topbar">
				<div className="brand-group">
					<img className="brand-icon" src="./openscreen.png" alt="SLScreen" />
					<span className="brand-title">SLScreen</span>
					<span className="badge-pill">
						{appInfo?.hasNativeWgc
							? t("nativeReady")
							: isTauriRuntime()
								? `v${appInfo?.version ?? "2.6.1"}`
								: t("webCaptureReadyBadge")}
					</span>
					<span style={{ fontSize: 11, color: "var(--muted)" }}>{t("noTelemetryBadge")}</span>
				</div>

				<div className="nav-tabs" role="tablist">
					<button
						type="button"
						role="tab"
						aria-selected={tab === "capture"}
						className={`nav-tab${tab === "capture" ? " active" : ""}`}
						onClick={() => setTab("capture")}
					>
						<Video size={14} />
						{t("tabCapture")}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={tab === "editor"}
						className={`nav-tab${tab === "editor" ? " active" : ""}`}
						disabled={!activeProject}
						onClick={() => setTab("editor")}
					>
						<Film size={14} />
						{t("tabEditor")}
					</button>
				</div>

				<div className="topbar-actions">
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => void toggleAnnotationMode()}
						title={t("hudDrawOpen")}
					>
						<PenTool size={14} />
						{t("annotateBtn")}
					</button>
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => void openHudMode(true)}
						title={`${t("compactHudBtn")} (Ctrl+Shift+M)`}
					>
						<Minimize2 size={14} />
						{t("compactHudBtn")}
					</button>
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => setLocale((l) => (l === "en" ? "vi" : "en"))}
						title={t("langToggleHint")}
					>
						<Globe size={14} />
						{locale === "en" ? "EN | VI" : "VI | EN"}
					</button>
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => setTheme((cur) => (cur === "dark" ? "light" : "dark"))}
						title={theme === "dark" ? t("themeLight") : t("themeDark")}
					>
						{theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
					</button>
				</div>
			</header>

			{tab === "editor" && activeProject ? (
				<StudioEditorView
					t={t}
					project={activeProject}
					presets={presets}
					onChangeProject={handleUpdateProject}
					onAutoZoom={() => void handleAutoZoom()}
					onAutoPace={() => void handleAutoPace()}
					onCreatePreset={handleCreatePreset}
					onDeletePreset={handleDeletePreset}
					onBackToCapture={() => setTab("capture")}
				/>
			) : (
				<CaptureView
					t={t}
					inventory={inventory}
					projects={projects}
					recordingState={recordingState}
					finalizingProgress={finalizingProgress}
					countdownSec={countdownSec}
					elapsedMs={elapsedMs}
					errorText={errorText}
					onRefreshSources={() => void refreshAll()}
					onRecoverRecordings={() => void handleRecoverRecordings()}
					onOpenRecordingsFolder={() => void openRecordingsFolder()}
					onStartRecording={(req, cd) => void handleStartRecording(req, cd)}
					onPauseRecording={() => {
						void pauseRecording();
						setRecordingState("paused");
					}}
					onResumeRecording={() => {
						void resumeRecording();
						setRecordingState("recording");
					}}
					onStopRecording={() => void handleStopRecording()}
					onOpenProject={(p) => {
						setActiveProject(p);
						setTab("editor");
					}}
					onDeleteProject={(id) => {
						void removeProject(id);
						setProjects((prev) => prev.filter((p) => p.id !== id));
						if (activeProject?.id === id) setActiveProject(null);
					}}
					onImportVideo={() => void handleImportVideo()}
					onDropVideoFile={(file) => void handleDropVideoFile(file)}
					onLoadSampleDemo={() => void handleLoadSampleDemo()}
					sampleBusy={sampleBusy}
					onToggleTeleprompter={() => void toggleTeleprompterWindow()}
					onOpenCompactHud={() => void openHudMode(true)}
					onToggleAnnotation={() => void toggleAnnotationMode()}
				/>
			)}
		</div>
	);
}
