import {
	ArrowLeft,
	ArrowUpRight,
	Bookmark,
	Check,
	Copy,
	Download,
	EyeOff,
	FolderOpen,
	Highlighter,
	Keyboard,
	MousePointer2,
	Pause,
	Play,
	Plus,
	Redo2,
	Share2,
	Sparkles,
	SquareDashed,
	StickyNote,
	SwatchBook,
	Trash2,
	Undo2,
	Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StringKey } from "../i18n/strings";
import {
	canvasPointToSourceNorm,
	computeViewportTransform,
	evaluateSpeedAt,
	formatChaptersBlock,
	renderStudioFrame,
	resolveOutputDimensions,
	sampleCursorAt,
} from "../lib/compositor";
import {
	type ExportFormat,
	type ExportProgress,
	type ExportResolution,
	exportStudioProject,
	resolveSafeMediaDurationMs,
} from "../lib/exporter";
import { SOLID_COLORS, STUDIO_GRADIENTS, sameAppearance } from "../lib/presets";
import { mediaFileUrl, openInFolder, pickExportSavePath } from "../lib/tauriBridge";
import type {
	AspectRatioId,
	CameraSpringId,
	FrameStyleId,
	KeystrokePositionId,
	OverlayKind,
	OverlayRegion,
	StudioPreset,
	StudioProject,
	StyleAppearance,
} from "../types";
import { QuickPublishModal } from "./QuickPublishModal";

const EDITOR_DRAW_COLORS = ["#4dc0d4", "#2f8fa3", "#8ad8e6", "#e3eff3", "#7c9aa6", "#c97a7e"];
type EditorToolMode = "select" | OverlayKind;

interface StudioEditorViewProps {
	t: (k: StringKey) => string;
	project: StudioProject;
	presets: StudioPreset[];
	onChangeProject: (next: StudioProject) => void;
	onAutoZoom: () => void;
	onAutoPace: () => void;
	onCreatePreset: (name: string, appearance: StyleAppearance) => Promise<void>;
	onDeletePreset: (id: string) => Promise<void>;
	onBackToCapture: () => void;
}

function formatMs(ms: number): string {
	const total = Math.max(0, ms / 1000);
	const m = Math.floor(total / 60);
	const s = (total % 60).toFixed(1).padStart(4, "0");
	return `${m}:${s}`;
}

export function StudioEditorView({
	t,
	project,
	presets,
	onChangeProject,
	onAutoZoom,
	onAutoPace,
	onCreatePreset,
	onDeletePreset,
	onBackToCapture,
}: StudioEditorViewProps) {
	const videoRef = useRef<HTMLVideoElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const exportAbortRef = useRef<AbortController | null>(null);
	const [playing, setPlaying] = useState(false);
	const [videoReady, setVideoReady] = useState(false);
	const [videoError, setVideoError] = useState<string | null>(null);
	const [currentMs, setCurrentMs] = useState(project.trimStartMs);
	const [history, setHistory] = useState<StudioProject[]>([]);
	const [future, setFuture] = useState<StudioProject[]>([]);

	const [presetsOpen, setPresetsOpen] = useState(false);
	const [newPresetName, setNewPresetName] = useState("");
	const [captionInput, setCaptionInput] = useState("");
	const [keystrokeInput, setKeystrokeInput] = useState("Ctrl + Shift + P");
	const [chapterInput, setChapterInput] = useState("");
	const [copiedChapters, setCopiedChapters] = useState(false);

	const [publishOpen, setPublishOpen] = useState(false);
	const [publishExistingPath, setPublishExistingPath] = useState<string | null>(null);

	const [exportOpen, setExportOpen] = useState(false);
	const [exportFormat, setExportFormat] = useState<ExportFormat>("mp4");
	const [exportRes, setExportRes] = useState<ExportResolution>(1080);
	const [exportFps, setExportFps] = useState<number>(60);
	const [exportBitrate, setExportBitrate] = useState<number>(12);
	const [exportBusy, setExportBusy] = useState(false);
	const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
	const [exportSavedPath, setExportSavedPath] = useState<string | null>(null);
	const [exportError, setExportError] = useState<string | null>(null);
	const [copiedForPath, setCopiedForPath] = useState<string | null>(null);

	const [editorTool, setEditorTool] = useState<EditorToolMode>("select");
	const [editorColor, setEditorColor] = useState<string>(EDITOR_DRAW_COLORS[0]);
	const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
	const [selectedZoomId, setSelectedZoomId] = useState<string | null>(null);
	const [selectedSpeedId, setSelectedSpeedId] = useState<string | null>(null);
	const [selectedCaptionId, setSelectedCaptionId] = useState<string | null>(null);
	const dragStateRef = useRef<{
		mode: "create" | "move";
		overlayId: string;
		startNormX: number;
		startNormY: number;
		origX: number;
		origY: number;
	} | null>(null);

	const commitChange = useCallback(
		(next: StudioProject) => {
			setHistory((prev) => [...prev.slice(-29), project]);
			setFuture([]);
			onChangeProject(next);
		},
		[onChangeProject, project],
	);

	const updateAppearance = useCallback(
		(patch: Partial<StyleAppearance>) => {
			commitChange({
				...project,
				appearance: { ...project.appearance, ...patch },
			});
		},
		[commitChange, project],
	);

	const undo = useCallback(() => {
		if (history.length === 0) return;
		const prev = history[history.length - 1];
		setHistory((h) => h.slice(0, -1));
		setFuture((f) => [project, ...f]);
		onChangeProject(prev);
	}, [history, onChangeProject, project]);

	const redo = useCallback(() => {
		if (future.length === 0) return;
		const next = future[0];
		setFuture((f) => f.slice(1));
		setHistory((h) => [...h, project]);
		onChangeProject(next);
	}, [future, onChangeProject, project]);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const tag = (e.target as HTMLElement | null)?.tagName;
			const inInput = tag === "INPUT" || tag === "TEXTAREA";
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
				e.preventDefault();
				undo();
			} else if (
				(e.ctrlKey || e.metaKey) &&
				(e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))
			) {
				e.preventDefault();
				redo();
			} else if (!inInput && e.code === "Space") {
				e.preventDefault();
				const v = videoRef.current;
				if (!v) return;
				if (v.paused) {
					void v.play();
					setPlaying(true);
				} else {
					v.pause();
					setPlaying(false);
				}
			} else if (!inInput && (e.key === "Delete" || e.key === "Backspace")) {
				if (selectedOverlayId) {
					e.preventDefault();
					commitChange({
						...project,
						overlays: (project.overlays ?? []).filter((o) => o.id !== selectedOverlayId),
					});
					setSelectedOverlayId(null);
				} else if (selectedZoomId) {
					e.preventDefault();
					commitChange({
						...project,
						zoomRegions: project.zoomRegions.filter((z) => z.id !== selectedZoomId),
					});
					setSelectedZoomId(null);
				} else if (selectedSpeedId) {
					e.preventDefault();
					commitChange({
						...project,
						speedRegions: project.speedRegions.filter((s) => s.id !== selectedSpeedId),
					});
					setSelectedSpeedId(null);
				} else if (selectedCaptionId) {
					e.preventDefault();
					commitChange({
						...project,
						captions: project.captions.filter((c) => c.id !== selectedCaptionId),
					});
					setSelectedCaptionId(null);
				}
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [
		commitChange,
		project,
		redo,
		selectedCaptionId,
		selectedOverlayId,
		selectedSpeedId,
		selectedZoomId,
		undo,
	]);

	const previewDims = useMemo(
		() => resolveOutputDimensions(project.appearance.aspectRatio, 540),
		[project.appearance.aspectRatio],
	);

	// Continuous Canvas2D studio render loop
	useEffect(() => {
		let raf = 0;
		const draw = () => {
			const canvas = canvasRef.current;
			const video = videoRef.current;
			if (canvas) {
				if (canvas.width !== previewDims.width || canvas.height !== previewDims.height) {
					canvas.width = previewDims.width;
					canvas.height = previewDims.height;
				}
				const ctx = canvas.getContext("2d");
				if (ctx) {
					const tMs = video ? video.currentTime * 1000 : currentMs;
					if (video && playing) {
						video.playbackRate = evaluateSpeedAt(project.speedRegions, tMs);
						setCurrentMs(tMs);
						if (tMs >= (project.trimEndMs || project.durationMs)) {
							video.currentTime = project.trimStartMs / 1000;
						}
					}
					renderStudioFrame(
						ctx,
						video && video.readyState >= 2 ? video : null,
						video?.videoWidth || project.width || 1920,
						video?.videoHeight || project.height || 1080,
						project,
						tMs,
						canvas.width,
						canvas.height,
					);
				}
			}
			raf = requestAnimationFrame(draw);
		};
		raf = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(raf);
	}, [currentMs, playing, previewDims.height, previewDims.width, project]);

	const togglePlay = () => {
		const video = videoRef.current;
		if (!video) return;
		if (video.paused) {
			if (
				video.currentTime * 1000 < project.trimStartMs ||
				video.currentTime * 1000 >= project.trimEndMs
			) {
				video.currentTime = project.trimStartMs / 1000;
			}
			void video.play();
			setPlaying(true);
		} else {
			video.pause();
			setPlaying(false);
		}
	};

	const seekTo = (ms: number) => {
		const clamped = Math.max(0, Math.min(project.durationMs, ms));
		setCurrentMs(clamped);
		if (videoRef.current) {
			videoRef.current.currentTime = clamped / 1000;
		}
	};

	const addZoomAtPlayhead = () => {
		const startMs = Math.max(0, Math.round(currentMs));
		const endMs = Math.min(project.durationMs, startMs + 2200);
		const cur = sampleCursorAt(project.cursorSamples, startMs);
		commitChange({
			...project,
			zoomRegions: [
				...project.zoomRegions,
				{
					id: `zoom-${Date.now()}`,
					startMs,
					endMs: Math.max(startMs + 600, endMs),
					zoom: 1.8,
					focusX: cur ? cur.normX : 0.5,
					focusY: cur ? cur.normY : 0.5,
					followCursor: true,
				},
			],
		});
	};

	const addSpeedAtPlayhead = () => {
		const startMs = Math.max(0, Math.round(currentMs));
		const endMs = Math.min(project.durationMs, startMs + 3000);
		commitChange({
			...project,
			speedRegions: [
				...project.speedRegions,
				{
					id: `speed-${Date.now()}`,
					startMs,
					endMs: Math.max(startMs + 500, endMs),
					rate: 2.0,
				},
			],
		});
	};

	const addCaptionAtPlayhead = () => {
		if (!captionInput.trim()) return;
		const startMs = Math.max(0, Math.round(currentMs));
		const endMs = Math.min(project.durationMs, startMs + 2800);
		commitChange({
			...project,
			captions: [
				...project.captions,
				{
					id: `cap-${Date.now()}`,
					startMs,
					endMs: Math.max(startMs + 500, endMs),
					text: captionInput.trim(),
				},
			],
		});
		setCaptionInput("");
	};

	const addKeystrokeAtPlayhead = () => {
		const keys = keystrokeInput.trim() || "Ctrl + Shift + P";
		const startMs = Math.max(0, Math.round(currentMs));
		const endMs = Math.min(project.durationMs, startMs + 1800);
		commitChange({
			...project,
			keystrokes: [
				...(project.keystrokes ?? []),
				{
					id: `key-${Date.now()}`,
					startMs,
					endMs: Math.max(startMs + 500, endMs),
					keys,
				},
			],
		});
	};

	const addOverlayAtPlayhead = (kind: OverlayKind) => {
		const startMs = Math.max(0, Math.round(currentMs));
		const endMs = Math.min(project.durationMs, startMs + 3200);
		const defaultLabel =
			kind === "blur"
				? t("blurBadge")
				: kind === "arrow"
					? t("arrowBadge")
					: kind === "highlight"
						? ""
						: kind === "note"
							? t("noteBadge")
							: t("calloutBadge");
		const created: OverlayRegion = {
			id: `${kind}-${Date.now()}`,
			kind,
			startMs,
			endMs: Math.max(startMs + 600, endMs),
			x: kind === "blur" ? 0.24 : 0.45,
			y: kind === "blur" ? 0.48 : 0.24,
			w: kind === "blur" ? 0.36 : kind === "arrow" ? 0.14 : 0.26,
			h: kind === "blur" ? 0.08 : kind === "arrow" ? -0.08 : 0.12,
			label: defaultLabel,
			color: editorColor,
		};
		commitChange({
			...project,
			overlays: [...(project.overlays ?? []), created],
		});
		setSelectedOverlayId(created.id);
	};

	const getCanvasNormCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const canvas = canvasRef.current;
		const video = videoRef.current;
		if (!canvas) return null;
		const rect = canvas.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return null;
		const cx = ((e.clientX - rect.left) / rect.width) * canvas.width;
		const cy = ((e.clientY - rect.top) / rect.height) * canvas.height;
		const xf = computeViewportTransform(
			project,
			video?.videoWidth || project.width || 1920,
			video?.videoHeight || project.height || 1080,
			canvas.width,
			canvas.height,
			currentMs,
		);
		return canvasPointToSourceNorm(xf, cx, cy);
	};

	const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (e.button !== 0) return;
		const pt = getCanvasNormCoords(e);
		if (!pt) return;

		if (editorTool === "select") {
			const active = (project.overlays ?? []).filter(
				(o) => currentMs >= o.startMs && currentMs <= o.endMs,
			);
			const hit = [...active].reverse().find((o) => {
				if (o.kind === "arrow") {
					const minX = Math.min(o.x, o.x + o.w) - 0.03;
					const maxX = Math.max(o.x, o.x + o.w) + 0.03;
					const minY = Math.min(o.y, o.y + o.h) - 0.03;
					const maxY = Math.max(o.y, o.y + o.h) + 0.03;
					return pt.normX >= minX && pt.normX <= maxX && pt.normY >= minY && pt.normY <= maxY;
				}
				return (
					pt.normX >= o.x &&
					pt.normX <= o.x + Math.max(0.06, Math.abs(o.w)) &&
					pt.normY >= o.y &&
					pt.normY <= o.y + Math.max(0.05, Math.abs(o.h))
				);
			});
			if (hit) {
				setSelectedOverlayId(hit.id);
				e.currentTarget.setPointerCapture(e.pointerId);
				dragStateRef.current = {
					mode: "move",
					overlayId: hit.id,
					startNormX: pt.normX,
					startNormY: pt.normY,
					origX: hit.x,
					origY: hit.y,
				};
			} else {
				setSelectedOverlayId(null);
			}
			return;
		}

		const startMs = Math.max(0, Math.round(currentMs));
		const endMs = Math.min(project.durationMs, startMs + 3400);
		const label =
			editorTool === "blur"
				? t("blurBadge")
				: editorTool === "arrow"
					? t("arrowBadge")
					: editorTool === "highlight"
						? ""
						: editorTool === "note"
							? t("noteBadge")
							: t("calloutBadge");
		const created: OverlayRegion = {
			id: `${editorTool}-${Date.now()}`,
			kind: editorTool,
			startMs,
			endMs: Math.max(startMs + 600, endMs),
			x: pt.normX,
			y: pt.normY,
			w: editorTool === "note" ? 0.22 : 0.04,
			h: editorTool === "note" ? 0.07 : 0.04,
			label,
			color: editorColor,
		};
		commitChange({
			...project,
			overlays: [...(project.overlays ?? []), created],
		});
		setSelectedOverlayId(created.id);
		e.currentTarget.setPointerCapture(e.pointerId);
		dragStateRef.current = {
			mode: "create",
			overlayId: created.id,
			startNormX: pt.normX,
			startNormY: pt.normY,
			origX: pt.normX,
			origY: pt.normY,
		};
	};

	const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const drag = dragStateRef.current;
		if (!drag) return;
		const pt = getCanvasNormCoords(e);
		if (!pt) return;

		onChangeProject({
			...project,
			overlays: (project.overlays ?? []).map((ov) => {
				if (ov.id !== drag.overlayId) return ov;
				if (drag.mode === "move") {
					const dx = pt.normX - drag.startNormX;
					const dy = pt.normY - drag.startNormY;
					return {
						...ov,
						x: Math.max(0, Math.min(0.95, drag.origX + dx)),
						y: Math.max(0, Math.min(0.95, drag.origY + dy)),
					};
				}
				if (ov.kind === "arrow") {
					return {
						...ov,
						x: drag.startNormX,
						y: drag.startNormY,
						w: pt.normX - drag.startNormX,
						h: pt.normY - drag.startNormY,
					};
				}
				return {
					...ov,
					x: Math.min(drag.startNormX, pt.normX),
					y: Math.min(drag.startNormY, pt.normY),
					w: Math.max(0.04, Math.abs(pt.normX - drag.startNormX)),
					h: Math.max(0.035, Math.abs(pt.normY - drag.startNormY)),
				};
			}),
		});
	};

	const handleCanvasPointerUp = () => {
		if (!dragStateRef.current) return;
		dragStateRef.current = null;
	};

	const addChapterAtPlayhead = () => {
		const title = chapterInput.trim() || `Chapter ${(project.chapters?.length ?? 0) + 1}`;
		commitChange({
			...project,
			chapters: [
				...(project.chapters ?? []),
				{
					id: `ch-${Date.now()}`,
					tMs: Math.max(0, Math.round(currentMs)),
					title,
				},
			],
		});
		setChapterInput("");
	};

	const copyChapters = async () => {
		const block = formatChaptersBlock(project.chapters);
		if (!block) return;
		try {
			await navigator.clipboard.writeText(block);
			setCopiedChapters(true);
			setTimeout(() => setCopiedChapters(false), 1800);
		} catch {
			// clipboard unavailable
		}
	};

	const runExport = async () => {
		setExportError(null);
		setExportSavedPath(null);
		const safeTitle = (project.title || "SLScreen")
			.replace(/[^a-z0-9-_]+/gi, "_")
			.replace(/^_+|_+$/g, "")
			.slice(0, 48);
		const suggested = `${safeTitle || "SLScreen"}.${exportFormat}`;
		const chosen = await pickExportSavePath(suggested, exportFormat);
		if (!chosen) return;

		setExportBusy(true);
		setExportProgress({ currentFrame: 0, totalFrames: 1, percent: 0 });
		const controller = new AbortController();
		exportAbortRef.current = controller;
		try {
			const saved = await exportStudioProject(
				project,
				{
					format: exportFormat,
					resolution: exportRes,
					fps: exportFps,
					bitrateMbps: exportBitrate,
					outputPath: chosen,
				},
				setExportProgress,
				controller.signal,
			);
			setExportSavedPath(saved);
		} catch (err) {
			setExportError(err instanceof Error ? err.message : String(err));
		} finally {
			exportAbortRef.current = null;
			setExportBusy(false);
		}
	};

	const copySavedPath = async (filePath: string) => {
		try {
			await navigator.clipboard.writeText(filePath);
			setCopiedForPath(filePath);
		} catch {
			// clipboard unavailable
		}
	};

	const builtInPresets = presets.filter((p) => p.builtIn);
	const userPresets = presets.filter((p) => !p.builtIn);
	const duration = Math.max(1, project.durationMs);
	const copiedPath = exportSavedPath !== null && copiedForPath === exportSavedPath;
	const videoSrcUrl = useMemo(() => mediaFileUrl(project.videoPath), [project.videoPath]);

	useEffect(() => {
		setVideoReady(false);
		setVideoError(videoSrcUrl ? null : t("videoDecodeError"));
	}, [t, videoSrcUrl]);

	const syncVideoMetadata = useCallback(
		(v: HTMLVideoElement) => {
			const safeDurMs = resolveSafeMediaDurationMs(project, v.duration);
			const nextWidth = v.videoWidth || project.width;
			const nextHeight = v.videoHeight || project.height;
			const dimsChanged = nextWidth !== project.width || nextHeight !== project.height;
			if (safeDurMs !== null || dimsChanged) {
				const finalDur = safeDurMs ?? project.durationMs;
				const shouldExpandTrimEnd =
					project.trimEndMs <= 2000 ||
					project.trimEndMs >= project.durationMs - 500 ||
					project.trimEndMs > finalDur;
				onChangeProject({
					...project,
					durationMs: finalDur,
					trimEndMs: shouldExpandTrimEnd ? finalDur : Math.min(project.trimEndMs, finalDur),
					width: nextWidth,
					height: nextHeight,
				});
			}
			const upperSec =
				Number.isFinite(v.duration) && v.duration > 0.1
					? Math.max(0.05, v.duration - 0.05)
					: Math.max(0.05, project.durationMs / 1000 - 0.05);
			const initialSec = Math.min(Math.max(0.05, project.trimStartMs / 1000), upperSec);
			if (v.paused && Math.abs(v.currentTime - initialSec) > 0.02) {
				try {
					v.currentTime = initialSec;
				} catch {
					// ignore initial seek errors before buffer ready
				}
			}
		},
		[onChangeProject, project],
	);

	return (
		<>
			<div className="editor-shell">
				<video
					ref={videoRef}
					src={videoSrcUrl}
					preload="auto"
					crossOrigin="anonymous"
					style={{ display: "none" }}
					onLoadedMetadata={(e) => syncVideoMetadata(e.currentTarget)}
					onDurationChange={(e) => syncVideoMetadata(e.currentTarget)}
					onLoadedData={() => {
						setVideoReady(true);
						setVideoError(null);
					}}
					onCanPlay={() => {
						setVideoReady(true);
						setVideoError(null);
					}}
					onError={() => {
						setVideoReady(false);
						setVideoError(t("videoDecodeError"));
					}}
					onEnded={() => setPlaying(false)}
				>
					<track kind="captions" />
				</video>

				<div className="preview-stage">
					<div
						style={{
							height: 44,
							padding: "0 12px",
							borderBottom: "1px solid var(--border)",
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							gap: 8,
						}}
					>
						<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
							<button type="button" className="btn btn-sm" onClick={onBackToCapture}>
								<ArrowLeft size={14} />
								{t("backToCapture")}
							</button>
							<span style={{ fontSize: 13, fontWeight: 700 }}>{project.title}</span>
						</div>

						<div style={{ display: "flex", alignItems: "center", gap: 6, position: "relative" }}>
							<button
								type="button"
								className="btn btn-sm"
								onClick={undo}
								disabled={history.length === 0}
								title={t("undo")}
							>
								<Undo2 size={14} />
							</button>
							<button
								type="button"
								className="btn btn-sm"
								onClick={redo}
								disabled={future.length === 0}
								title={t("redo")}
							>
								<Redo2 size={14} />
							</button>

							<div style={{ position: "relative" }}>
								<button
									type="button"
									className="btn btn-sm"
									onClick={() => setPresetsOpen((v) => !v)}
								>
									<SwatchBook size={14} />
									{t("presetsBtn")}
								</button>
								{presetsOpen ? (
									<div className="popover-menu">
										<div className="section-title" style={{ padding: "4px 8px" }}>
											{t("studioPresetsGroup")}
										</div>
										{builtInPresets.map((p) => {
											const active = sameAppearance(project.appearance, p.appearance);
											return (
												<button
													key={p.id}
													type="button"
													className={`popover-row${active ? " active" : ""}`}
													onClick={() => {
														commitChange({ ...project, appearance: { ...p.appearance } });
														setPresetsOpen(false);
													}}
												>
													<span>{p.name}</span>
													<span style={{ fontSize: 11, color: "var(--muted)" }}>{p.badge}</span>
												</button>
											);
										})}
										{userPresets.length > 0 ? (
											<>
												<div className="section-title" style={{ padding: "6px 8px 2px" }}>
													{t("savedPresetsGroup")}
												</div>
												{userPresets.map((p) => (
													<div key={p.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
														<button
															type="button"
															className={`popover-row${sameAppearance(project.appearance, p.appearance) ? " active" : ""}`}
															onClick={() => {
																commitChange({ ...project, appearance: { ...p.appearance } });
																setPresetsOpen(false);
															}}
														>
															<span>{p.name}</span>
															<span style={{ fontSize: 11, color: "var(--muted)" }}>{p.badge}</span>
														</button>
														<button
															type="button"
															className="btn btn-sm"
															onClick={() => void onDeletePreset(p.id)}
														>
															<Trash2 size={12} />
														</button>
													</div>
												))}
											</>
										) : null}
										<div
											style={{
												borderTop: "1px solid var(--border)",
												paddingTop: 8,
												marginTop: 4,
												display: "flex",
												gap: 6,
											}}
										>
											<input
												className="input-field"
												value={newPresetName}
												placeholder={t("presetNamePlaceholder")}
												onChange={(e) => setNewPresetName(e.target.value)}
											/>
											<button
												type="button"
												className="btn btn-primary btn-sm"
												onClick={() => {
													if (!newPresetName.trim()) return;
													void onCreatePreset(newPresetName.trim(), project.appearance);
													setNewPresetName("");
												}}
											>
												{t("save")}
											</button>
										</div>
									</div>
								) : null}
							</div>

							<button
								type="button"
								className="btn btn-sm"
								onClick={() => {
									setExportOpen(true);
									setExportSavedPath(null);
									setExportError(null);
								}}
							>
								<Download size={14} />
								{t("exportBtn")}
							</button>

							<button
								type="button"
								className="btn btn-primary btn-sm"
								onClick={() => {
									setPublishExistingPath(null);
									setPublishOpen(true);
								}}
							>
								<Share2 size={14} />
								{t("quickPublishBtn")}
							</button>
						</div>
					</div>

					<div className="editor-draw-bar">
						<div className="chip-row" style={{ alignItems: "center" }}>
							{(
								[
									["select", MousePointer2, t("editorToolSelect")],
									["callout", SquareDashed, t("editorToolCallout")],
									["arrow", ArrowUpRight, t("editorToolArrow")],
									["highlight", Highlighter, t("editorToolHighlight")],
									["note", StickyNote, t("editorToolNote")],
									["blur", EyeOff, t("editorToolBlur")],
								] as Array<[EditorToolMode, typeof MousePointer2, string]>
							).map(([mode, Icon, label]) => (
								<button
									key={mode}
									type="button"
									className={`chip-btn${editorTool === mode ? " active" : ""}`}
									style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
									onClick={() => setEditorTool(mode)}
								>
									<Icon size={12} />
									{label}
								</button>
							))}
						</div>
						<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
							{EDITOR_DRAW_COLORS.map((hex) => (
								<button
									key={hex}
									type="button"
									className={`hud-color-dot${editorColor === hex ? " active" : ""}`}
									style={{ background: hex }}
									onClick={() => {
										setEditorColor(hex);
										if (selectedOverlayId) {
											commitChange({
												...project,
												overlays: (project.overlays ?? []).map((o) =>
													o.id === selectedOverlayId ? { ...o, color: hex } : o,
												),
											});
										}
									}}
									title={hex}
								/>
							))}
						</div>
					</div>

					<div className="preview-canvas-wrap" style={{ position: "relative" }}>
						<canvas
							ref={canvasRef}
							className="preview-canvas"
							style={{ cursor: editorTool === "select" ? "grab" : "crosshair" }}
							onPointerDown={handleCanvasPointerDown}
							onPointerMove={handleCanvasPointerMove}
							onPointerUp={handleCanvasPointerUp}
						/>
						{!videoReady && !videoError ? (
							<div
								style={{
									position: "absolute",
									bottom: 14,
									left: "50%",
									transform: "translateX(-50%)",
									padding: "6px 12px",
									borderRadius: 99,
									background: "rgba(7, 19, 28, 0.85)",
									border: "1px solid var(--border)",
									color: "#eef8ff",
									fontSize: 12,
								}}
							>
								{t("videoLoadingHint")}
							</div>
						) : null}
						{videoError ? (
							<div
								style={{
									position: "absolute",
									bottom: 14,
									left: "50%",
									transform: "translateX(-50%)",
									padding: "10px 14px",
									borderRadius: 10,
									background: "rgba(32, 10, 14, 0.94)",
									border: "1px solid var(--danger)",
									color: "#ffd9de",
									fontSize: 12,
									display: "flex",
									alignItems: "center",
									gap: 10,
									maxWidth: "90%",
								}}
							>
								<span>{videoError}</span>
								<button
									type="button"
									className="btn btn-sm"
									onClick={() => void openInFolder(project.videoPath)}
								>
									<FolderOpen size={13} />
									{t("showInFolder")}
								</button>
							</div>
						) : null}
					</div>

					<div className="transport-bar">
						<button type="button" className="btn btn-sm" onClick={togglePlay}>
							{playing ? <Pause size={14} /> : <Play size={14} />}
						</button>
						<input
							type="range"
							min={0}
							max={duration}
							step={20}
							value={Math.min(duration, currentMs)}
							style={{ flex: 1, accentColor: "var(--accent)" }}
							onChange={(e) => seekTo(Number(e.target.value))}
						/>
						<span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--muted)" }}>
							{formatMs(currentMs)} / {formatMs(duration)}
						</span>
					</div>
				</div>

				<div className="timeline-pane">
					<div
						style={{
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							gap: 8,
						}}
					>
						<span className="section-title">{t("timelineTitle")}</span>
						<div className="chip-row">
							<button type="button" className="btn btn-sm" onClick={onAutoZoom}>
								<Sparkles size={13} />
								{t("autoZoomBtn")}
							</button>
							<button type="button" className="btn btn-sm" onClick={onAutoPace}>
								<Zap size={13} />
								{t("smartPaceBtn")}
							</button>
							<button type="button" className="btn btn-sm" onClick={addZoomAtPlayhead}>
								{t("addZoomBtn")}
							</button>
							<button type="button" className="btn btn-sm" onClick={addSpeedAtPlayhead}>
								{t("addSpeedBtn")}
							</button>
							<button
								type="button"
								className="btn btn-sm"
								onClick={() => addOverlayAtPlayhead("blur")}
							>
								<EyeOff size={13} />
								{t("addBlurBtn")}
							</button>
							<button
								type="button"
								className="btn btn-sm"
								onClick={() => addOverlayAtPlayhead("callout")}
							>
								<SquareDashed size={13} />
								{t("addCalloutBtn")}
							</button>
						</div>
					</div>

					<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 12 }}>
						<label style={{ display: "flex", alignItems: "center", gap: 8 }}>
							<span style={{ color: "var(--muted)", whiteSpace: "nowrap" }}>
								{t("trimStart")}: {formatMs(project.trimStartMs)}
							</span>
							<input
								type="range"
								min={0}
								max={Math.max(0, project.trimEndMs - 300)}
								value={project.trimStartMs}
								style={{ flex: 1, accentColor: "var(--danger)" }}
								onChange={(e) => commitChange({ ...project, trimStartMs: Number(e.target.value) })}
							/>
						</label>
						<label style={{ display: "flex", alignItems: "center", gap: 8 }}>
							<span style={{ color: "var(--muted)", whiteSpace: "nowrap" }}>
								{t("trimEnd")}: {formatMs(project.trimEndMs)}
							</span>
							<input
								type="range"
								min={Math.min(duration, project.trimStartMs + 300)}
								max={duration}
								value={project.trimEndMs || duration}
								style={{ flex: 1, accentColor: "var(--danger)" }}
								onChange={(e) => commitChange({ ...project, trimEndMs: Number(e.target.value) })}
							/>
						</label>
					</div>

					<div className="timeline-lanes">
						<div className="timeline-lane-row">
							<span className="timeline-lane-label">{t("laneZoom")}</span>
							<div
								className="timeline-track"
								role="slider"
								tabIndex={0}
								aria-label={t("laneZoom")}
								aria-valuemin={0}
								aria-valuemax={duration}
								aria-valuenow={Math.round(currentMs)}
								onClick={(e) => {
									const rect = e.currentTarget.getBoundingClientRect();
									seekTo(((e.clientX - rect.left) / Math.max(1, rect.width)) * duration);
								}}
								onKeyDown={(e) => {
									if (e.key === "ArrowLeft") seekTo(currentMs - 500);
									else if (e.key === "ArrowRight") seekTo(currentMs + 500);
								}}
							>
								{project.zoomRegions.map((z) => (
									<button
										type="button"
										key={z.id}
										className="timeline-pill"
										style={{
											left: `${(z.startMs / duration) * 100}%`,
											width: `${Math.max(2.2, ((z.endMs - z.startMs) / duration) * 100)}%`,
											background:
												selectedZoomId === z.id
													? "rgba(59, 167, 186, 0.44)"
													: "rgba(59, 167, 186, 0.22)",
											border:
												selectedZoomId === z.id
													? "1.5px solid var(--fg)"
													: "1px solid var(--accent)",
											color: "var(--fg)",
											cursor: "pointer",
										}}
										title={`${z.zoom.toFixed(2)}x (${formatMs(z.startMs)} - ${formatMs(z.endMs)})`}
										onClick={(e) => {
											e.stopPropagation();
											setSelectedZoomId(z.id);
											setSelectedOverlayId(null);
											setSelectedSpeedId(null);
											setSelectedCaptionId(null);
											seekTo(z.startMs + 80);
										}}
									>
										{z.zoom.toFixed(1)}x
									</button>
								))}
								<div
									className="playhead-line"
									style={{ left: `${(currentMs / duration) * 100}%` }}
								/>
							</div>
						</div>

						<div className="timeline-lane-row">
							<span className="timeline-lane-label">{t("laneOverlays")}</span>
							<div
								className="timeline-track"
								role="slider"
								tabIndex={0}
								aria-label={t("laneOverlays")}
								aria-valuemin={0}
								aria-valuemax={duration}
								aria-valuenow={Math.round(currentMs)}
								onClick={(e) => {
									const rect = e.currentTarget.getBoundingClientRect();
									seekTo(((e.clientX - rect.left) / Math.max(1, rect.width)) * duration);
								}}
								onKeyDown={(e) => {
									if (e.key === "ArrowLeft") seekTo(currentMs - 500);
									else if (e.key === "ArrowRight") seekTo(currentMs + 500);
								}}
							>
								{(project.overlays ?? []).map((ov) => (
									<button
										type="button"
										key={ov.id}
										className="timeline-pill"
										style={{
											left: `${(ov.startMs / duration) * 100}%`,
											width: `${Math.max(2.5, ((ov.endMs - ov.startMs) / duration) * 100)}%`,
											background:
												selectedOverlayId === ov.id
													? "rgba(78, 184, 203, 0.38)"
													: "rgba(59, 167, 186, 0.18)",
											border: `1px solid ${ov.color || "var(--accent)"}`,
											color: "var(--fg)",
											cursor: "pointer",
										}}
										onClick={(e) => {
											e.stopPropagation();
											setSelectedOverlayId(ov.id);
											seekTo(ov.startMs + 50);
										}}
									>
										{ov.label || ov.kind}
									</button>
								))}
								{project.captions.map((c) => (
									<button
										type="button"
										key={c.id}
										className="timeline-pill"
										style={{
											left: `${(c.startMs / duration) * 100}%`,
											width: `${Math.max(3, ((c.endMs - c.startMs) / duration) * 100)}%`,
											background:
												selectedCaptionId === c.id
													? "rgba(59, 167, 186, 0.36)"
													: "rgba(59, 167, 186, 0.15)",
											border:
												selectedCaptionId === c.id
													? "1.5px solid var(--fg)"
													: "1px solid var(--accent-border)",
											color: "var(--fg)",
											cursor: "pointer",
										}}
										onClick={(e) => {
											e.stopPropagation();
											setSelectedCaptionId(c.id);
											setSelectedOverlayId(null);
											setSelectedZoomId(null);
											setSelectedSpeedId(null);
											seekTo(c.startMs + 50);
										}}
									>
										{c.text}
									</button>
								))}
								<div
									className="playhead-line"
									style={{ left: `${(currentMs / duration) * 100}%` }}
								/>
							</div>
						</div>

						<div className="timeline-lane-row">
							<span className="timeline-lane-label">{t("laneSpeedKeys")}</span>
							<div
								className="timeline-track"
								role="slider"
								tabIndex={0}
								aria-label={t("laneSpeedKeys")}
								aria-valuemin={0}
								aria-valuemax={duration}
								aria-valuenow={Math.round(currentMs)}
								onClick={(e) => {
									const rect = e.currentTarget.getBoundingClientRect();
									seekTo(((e.clientX - rect.left) / Math.max(1, rect.width)) * duration);
								}}
								onKeyDown={(e) => {
									if (e.key === "ArrowLeft") seekTo(currentMs - 500);
									else if (e.key === "ArrowRight") seekTo(currentMs + 500);
								}}
							>
								{project.speedRegions.map((s) => (
									<button
										type="button"
										key={s.id}
										className="timeline-pill"
										style={{
											left: `${(s.startMs / duration) * 100}%`,
											width: `${Math.max(2, ((s.endMs - s.startMs) / duration) * 100)}%`,
											background:
												selectedSpeedId === s.id
													? "rgba(78, 184, 203, 0.38)"
													: "rgba(78, 184, 203, 0.18)",
											border:
												selectedSpeedId === s.id
													? "1.5px solid var(--fg)"
													: "1px solid var(--border-hi)",
											color: "var(--fg)",
											cursor: "pointer",
										}}
										onClick={(e) => {
											e.stopPropagation();
											setSelectedSpeedId(s.id);
											setSelectedOverlayId(null);
											setSelectedZoomId(null);
											setSelectedCaptionId(null);
											seekTo(s.startMs + 50);
										}}
									>
										{s.rate}x
									</button>
								))}
								{(project.keystrokes ?? []).map((k) => (
									<div
										key={k.id}
										className="timeline-pill"
										style={{
											left: `${(k.startMs / duration) * 100}%`,
											width: `${Math.max(3, ((k.endMs - k.startMs) / duration) * 100)}%`,
											background: "rgba(124, 154, 166, 0.22)",
											border: "1px solid var(--border-hi)",
											color: "var(--fg)",
											fontSize: 9,
										}}
										title={k.keys}
									>
										{k.keys}
									</div>
								))}
								<div
									className="playhead-line"
									style={{ left: `${(currentMs / duration) * 100}%` }}
								/>
							</div>
						</div>
					</div>

					<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
						<input
							className="input-field"
							value={captionInput}
							placeholder={t("captionPlaceholder")}
							onChange={(e) => setCaptionInput(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter") addCaptionAtPlayhead();
							}}
						/>
						<button type="button" className="btn btn-sm" onClick={addCaptionAtPlayhead}>
							<Plus size={13} />
							{t("addCaptionBtn")}
						</button>
						<span style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
							{project.zoomRegions.length} {t("zoomCount")} | {project.captions.length}{" "}
							{t("captionCount")}
						</span>
					</div>
				</div>

				<aside className="inspector-pane">
					{selectedZoomId
						? (() => {
								const z = project.zoomRegions.find((item) => item.id === selectedZoomId);
								if (!z) return null;
								return (
									<div
										style={{
											padding: 10,
											borderRadius: 10,
											border: "1px solid var(--accent-border)",
											background: "var(--accent-soft)",
											display: "flex",
											flexDirection: "column",
											gap: 8,
										}}
									>
										<div
											style={{
												display: "flex",
												justifyContent: "space-between",
												alignItems: "center",
											}}
										>
											<span className="section-title">{t("selectedZoomTitle")}</span>
											<button
												type="button"
												className="btn btn-sm"
												onClick={() => {
													commitChange({
														...project,
														zoomRegions: project.zoomRegions.filter((item) => item.id !== z.id),
													});
													setSelectedZoomId(null);
												}}
												title={t("deleteItemBtn")}
											>
												<Trash2 size={12} />
											</button>
										</div>
										<label
											style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}
										>
											<span>
												{t("zoomLevelLabel")}: {z.zoom.toFixed(2)}x
											</span>
											<input
												type="range"
												min={125}
												max={250}
												step={5}
												value={Math.round(z.zoom * 100)}
												style={{ accentColor: "var(--accent)" }}
												onChange={(e) =>
													onChangeProject({
														...project,
														zoomRegions: project.zoomRegions.map((item) =>
															item.id === z.id
																? { ...item, zoom: Number(e.target.value) / 100 }
																: item,
														),
													})
												}
											/>
										</label>
										<label className="toggle-row" style={{ padding: "4px 0", borderBottom: 0 }}>
											<span>{t("followCursorLabel")}</span>
											<input
												type="checkbox"
												className="switch-pill"
												checked={z.followCursor !== false}
												onChange={(e) =>
													commitChange({
														...project,
														zoomRegions: project.zoomRegions.map((item) =>
															item.id === z.id ? { ...item, followCursor: e.target.checked } : item,
														),
													})
												}
											/>
										</label>
									</div>
								);
							})()
						: null}

					{selectedSpeedId
						? (() => {
								const sp = project.speedRegions.find((item) => item.id === selectedSpeedId);
								if (!sp) return null;
								return (
									<div
										style={{
											padding: 10,
											borderRadius: 10,
											border: "1px solid var(--border-hi)",
											background: "var(--surface-2)",
											display: "flex",
											flexDirection: "column",
											gap: 8,
										}}
									>
										<div
											style={{
												display: "flex",
												justifyContent: "space-between",
												alignItems: "center",
											}}
										>
											<span className="section-title">{t("selectedSpeedTitle")}</span>
											<button
												type="button"
												className="btn btn-sm"
												onClick={() => {
													commitChange({
														...project,
														speedRegions: project.speedRegions.filter((item) => item.id !== sp.id),
													});
													setSelectedSpeedId(null);
												}}
												title={t("deleteItemBtn")}
											>
												<Trash2 size={12} />
											</button>
										</div>
										<div className="chip-row">
											{[1.5, 2, 2.5, 3].map((rate) => (
												<button
													key={rate}
													type="button"
													className={`chip-btn${Math.abs(sp.rate - rate) < 0.05 ? " active" : ""}`}
													onClick={() =>
														commitChange({
															...project,
															speedRegions: project.speedRegions.map((item) =>
																item.id === sp.id ? { ...item, rate } : item,
															),
														})
													}
												>
													{rate}x
												</button>
											))}
										</div>
									</div>
								);
							})()
						: null}

					{selectedCaptionId
						? (() => {
								const cap = project.captions.find((item) => item.id === selectedCaptionId);
								if (!cap) return null;
								return (
									<div
										style={{
											padding: 10,
											borderRadius: 10,
											border: "1px solid var(--accent-border)",
											background: "var(--accent-soft)",
											display: "flex",
											flexDirection: "column",
											gap: 8,
										}}
									>
										<div
											style={{
												display: "flex",
												justifyContent: "space-between",
												alignItems: "center",
											}}
										>
											<span className="section-title">{t("selectedCaptionTitle")}</span>
											<button
												type="button"
												className="btn btn-sm"
												onClick={() => {
													commitChange({
														...project,
														captions: project.captions.filter((item) => item.id !== cap.id),
													});
													setSelectedCaptionId(null);
												}}
												title={t("deleteItemBtn")}
											>
												<Trash2 size={12} />
											</button>
										</div>
										<input
											className="input-field"
											value={cap.text}
											onChange={(e) =>
												onChangeProject({
													...project,
													captions: project.captions.map((item) =>
														item.id === cap.id ? { ...item, text: e.target.value } : item,
													),
												})
											}
										/>
									</div>
								);
							})()
						: null}

					<div className="section-title">{t("sectionBackground")}</div>

					<div>
						<div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
							{t("aspectRatio")}
						</div>
						<div className="chip-row">
							{(["16:9", "9:16", "1:1", "4:3"] as AspectRatioId[]).map((ratio) => (
								<button
									key={ratio}
									type="button"
									className={`chip-btn${project.appearance.aspectRatio === ratio ? " active" : ""}`}
									onClick={() => updateAppearance({ aspectRatio: ratio })}
								>
									{ratio}
								</button>
							))}
						</div>
					</div>

					<div>
						<div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
							{t("aquaSwatchesLabel")}
						</div>
						<div className="swatch-grid">
							{STUDIO_GRADIENTS.map((g) => (
								<button
									key={g.name}
									type="button"
									title={g.name}
									className={`swatch-btn${project.appearance.wallpaper === g.css ? " active" : ""}`}
									style={{ background: g.css }}
									onClick={() => updateAppearance({ wallpaper: g.css })}
								/>
							))}
						</div>
					</div>

					<div className="swatch-grid">
						{SOLID_COLORS.map((hex) => (
							<button
								key={hex}
								type="button"
								title={hex}
								className={`swatch-btn${project.appearance.wallpaper === hex ? " active" : ""}`}
								style={{ background: hex }}
								onClick={() => updateAppearance({ wallpaper: hex })}
							/>
						))}
					</div>

					<div>
						<div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
							{t("frameStyle")}
						</div>
						<div className="chip-row">
							{(
								[
									["none", t("frameNone")],
									["macos-dark", t("frameMacDark")],
									["macos-light", t("frameMacLight")],
									["win11-dark", t("frameWinDark")],
								] as Array<[FrameStyleId, string]>
							).map(([id, label]) => (
								<button
									key={id}
									type="button"
									className={`chip-btn${project.appearance.frame === id ? " active" : ""}`}
									onClick={() => updateAppearance({ frame: id })}
								>
									{label}
								</button>
							))}
						</div>
					</div>

					<label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
						<span>
							{t("paddingLabel")}: {project.appearance.padding}px
						</span>
						<input
							type="range"
							min={0}
							max={96}
							value={project.appearance.padding}
							style={{ accentColor: "var(--accent)" }}
							onChange={(e) => updateAppearance({ padding: Number(e.target.value) })}
						/>
					</label>

					<label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
						<span>
							{t("radiusLabel")}: {project.appearance.borderRadius}px
						</span>
						<input
							type="range"
							min={0}
							max={32}
							value={project.appearance.borderRadius}
							style={{ accentColor: "var(--accent)" }}
							onChange={(e) => updateAppearance({ borderRadius: Number(e.target.value) })}
						/>
					</label>

					<label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
						<span>
							{t("shadowLabel")}: {Math.round(project.appearance.shadowIntensity * 100)}%
						</span>
						<input
							type="range"
							min={0}
							max={100}
							value={Math.round(project.appearance.shadowIntensity * 100)}
							style={{ accentColor: "var(--accent)" }}
							onChange={(e) => updateAppearance({ shadowIntensity: Number(e.target.value) / 100 })}
						/>
					</label>

					<label className="toggle-row">
						<span>{t("cursorHighlight")}</span>
						<input
							type="checkbox"
							checked={project.appearance.cursorHighlight}
							onChange={(e) => updateAppearance({ cursorHighlight: e.target.checked })}
						/>
					</label>

					<div className="section-title" style={{ marginTop: 4 }}>
						{t("sectionEffects")}
					</div>

					<div>
						<div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
							{t("cameraSpringLabel")}
						</div>
						<div className="chip-row">
							{(
								[
									["gentle", t("springGentle")],
									["balanced", t("springBalanced")],
									["snappy", t("springSnappy")],
								] as Array<[CameraSpringId, string]>
							).map(([mode, label]) => (
								<button
									key={mode}
									type="button"
									className={`chip-btn${(project.appearance.cameraSpring ?? "balanced") === mode ? " active" : ""}`}
									onClick={() => updateAppearance({ cameraSpring: mode })}
								>
									{label}
								</button>
							))}
						</div>
					</div>

					<label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
						<span>
							{t("spotlightLabel")}:{" "}
							{Math.round((project.appearance.spotlightIntensity ?? 0) * 100)}%
						</span>
						<input
							type="range"
							min={0}
							max={75}
							value={Math.round((project.appearance.spotlightIntensity ?? 0) * 100)}
							style={{ accentColor: "var(--accent)" }}
							onChange={(e) =>
								updateAppearance({ spotlightIntensity: Number(e.target.value) / 100 })
							}
						/>
					</label>

					<label className="toggle-row">
						<span>{t("cursorTrailLabel")}</span>
						<input
							type="checkbox"
							checked={Boolean(project.appearance.cursorTrail)}
							onChange={(e) => updateAppearance({ cursorTrail: e.target.checked })}
						/>
					</label>

					<label className="toggle-row">
						<span>{t("keystrokeHudLabel")}</span>
						<input
							type="checkbox"
							checked={project.appearance.keystrokeHud ?? true}
							onChange={(e) => updateAppearance({ keystrokeHud: e.target.checked })}
						/>
					</label>

					{project.appearance.keystrokeHud !== false ? (
						<div>
							<div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
								{t("keystrokePosLabel")}
							</div>
							<div className="chip-row" style={{ marginBottom: 8 }}>
								{(
									[
										["bottom-left", t("posBottomLeft")],
										["bottom-right", t("posBottomRight")],
										["top-center", t("posTopCenter")],
									] as Array<[KeystrokePositionId, string]>
								).map(([pos, label]) => (
									<button
										key={pos}
										type="button"
										className={`chip-btn${(project.appearance.keystrokePosition ?? "bottom-left") === pos ? " active" : ""}`}
										onClick={() => updateAppearance({ keystrokePosition: pos })}
									>
										{label}
									</button>
								))}
							</div>
							<div style={{ display: "flex", gap: 6 }}>
								<input
									className="input-field"
									value={keystrokeInput}
									placeholder={t("keystrokePlaceholder")}
									onChange={(e) => setKeystrokeInput(e.target.value)}
								/>
								<button type="button" className="btn btn-sm" onClick={addKeystrokeAtPlayhead}>
									<Keyboard size={13} />
								</button>
							</div>
						</div>
					) : null}

					{(project.overlays ?? []).length > 0 ? (
						<div>
							<div className="section-title" style={{ marginBottom: 6 }}>
								{t("overlaysSection")} ({project.overlays.length})
							</div>
							<div className="inspector-mini-list">
								{project.overlays.map((ov) => (
									<div
										key={ov.id}
										className="inspector-mini-row"
										style={{
											borderColor: selectedOverlayId === ov.id ? "var(--accent)" : undefined,
											flexDirection: "column",
											alignItems: "stretch",
											gap: 5,
										}}
									>
										<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
											<span
												style={{
													width: 8,
													height: 8,
													borderRadius: "50%",
													background: ov.color || "#3ba7ba",
													flexShrink: 0,
												}}
											/>
											<input
												className="input-field"
												style={{ padding: "3px 6px", fontSize: 12 }}
												value={ov.label}
												placeholder={t("overlayLabelPlaceholder")}
												onFocus={() => {
													setSelectedOverlayId(ov.id);
													seekTo(ov.startMs + 50);
												}}
												onChange={(e) =>
													onChangeProject({
														...project,
														overlays: project.overlays.map((x) =>
															x.id === ov.id ? { ...x, label: e.target.value } : x,
														),
													})
												}
											/>
											<button
												type="button"
												className="btn btn-sm"
												onClick={() => {
													commitChange({
														...project,
														overlays: project.overlays.filter((x) => x.id !== ov.id),
													});
													if (selectedOverlayId === ov.id) setSelectedOverlayId(null);
												}}
											>
												<Trash2 size={11} />
											</button>
										</div>
									</div>
								))}
							</div>
						</div>
					) : null}

					<div>
						<div
							style={{
								display: "flex",
								alignItems: "center",
								justifyContent: "space-between",
								marginBottom: 6,
							}}
						>
							<span className="section-title">{t("chaptersSection")}</span>
							{(project.chapters ?? []).length > 0 ? (
								<button type="button" className="btn btn-sm" onClick={() => void copyChapters()}>
									{copiedChapters ? <Check size={12} /> : <Copy size={12} />}
									{copiedChapters ? t("copiedChaptersBtn") : t("copyChaptersBtn")}
								</button>
							) : null}
						</div>
						<div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
							<input
								className="input-field"
								value={chapterInput}
								placeholder={t("chapterPlaceholder")}
								onChange={(e) => setChapterInput(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") addChapterAtPlayhead();
								}}
							/>
							<button type="button" className="btn btn-sm" onClick={addChapterAtPlayhead}>
								<Bookmark size={13} />
							</button>
						</div>
						{(project.chapters ?? []).length > 0 ? (
							<div className="inspector-mini-list">
								{project.chapters.map((ch) => (
									<div key={ch.id} className="inspector-mini-row">
										<button
											type="button"
											className="popover-row"
											style={{ padding: "2px 4px", fontSize: 12 }}
											onClick={() => seekTo(ch.tMs)}
										>
											<span>{ch.title}</span>
											<span
												style={{
													fontFamily: "var(--font-mono)",
													fontSize: 11,
													color: "var(--muted)",
												}}
											>
												{formatMs(ch.tMs)}
											</span>
										</button>
										<button
											type="button"
											className="btn btn-sm"
											onClick={() =>
												commitChange({
													...project,
													chapters: project.chapters.filter((x) => x.id !== ch.id),
												})
											}
										>
											<Trash2 size={11} />
										</button>
									</div>
								))}
							</div>
						) : null}
					</div>
				</aside>
			</div>

			{exportOpen ? (
				<div className="modal-backdrop">
					<div className="modal-card">
						<div>
							<h3 style={{ margin: 0, fontSize: 17 }}>{t("exportTitle")}</h3>
							<p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>
								{t("exportSubtitle")}
							</p>
						</div>

						<div>
							<div className="section-title" style={{ marginBottom: 6 }}>
								{t("quickProfiles")}
							</div>
							<div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
								<button
									type="button"
									className={`chip-btn${exportFormat === "mp4" && exportRes === 1080 && exportFps === 60 ? " active" : ""}`}
									disabled={exportBusy}
									onClick={() => {
										setExportFormat("mp4");
										setExportRes(1080);
										setExportFps(60);
										setExportBitrate(14);
									}}
								>
									{t("profileYoutube")}
								</button>
								<button
									type="button"
									className={`chip-btn${exportFormat === "mp4" && exportRes === 720 && exportFps === 30 ? " active" : ""}`}
									disabled={exportBusy}
									onClick={() => {
										setExportFormat("mp4");
										setExportRes(720);
										setExportFps(30);
										setExportBitrate(4);
									}}
								>
									{t("profileDiscord")}
								</button>
								<button
									type="button"
									className={`chip-btn${exportFormat === "gif" ? " active" : ""}`}
									disabled={exportBusy}
									onClick={() => {
										setExportFormat("gif");
										setExportRes(720);
										setExportFps(15);
									}}
								>
									{t("profileReadmeGif")}
								</button>
							</div>
						</div>

						<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
							<button
								type="button"
								className={`chip-btn${exportFormat === "mp4" ? " active" : ""}`}
								disabled={exportBusy}
								onClick={() => setExportFormat("mp4")}
							>
								{t("formatMp4")}
							</button>
							<button
								type="button"
								className={`chip-btn${exportFormat === "gif" ? " active" : ""}`}
								disabled={exportBusy}
								onClick={() => {
									setExportFormat("gif");
									setExportFps(15);
								}}
							>
								{t("formatGif")}
							</button>
						</div>

						{exportFormat === "mp4" ? (
							<div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 12 }}>
								<span style={{ color: "var(--muted)" }}>{t("resolutionLabel")}:</span>
								{([720, 1080] as ExportResolution[]).map((r) => (
									<button
										key={r}
										type="button"
										className={`chip-btn${exportRes === r ? " active" : ""}`}
										disabled={exportBusy}
										onClick={() => setExportRes(r)}
									>
										{r}p
									</button>
								))}
								{[30, 60].map((f) => (
									<button
										key={f}
										type="button"
										className={`chip-btn${exportFps === f ? " active" : ""}`}
										disabled={exportBusy}
										onClick={() => setExportFps(f)}
									>
										{f} FPS
									</button>
								))}
							</div>
						) : null}

						{exportBusy && exportProgress ? (
							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								<div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
									<span>
										{t("exportingFrames")} ({exportProgress.currentFrame} /{" "}
										{exportProgress.totalFrames} {t("exportFramesUnit")})
									</span>
									<strong>{Math.round(exportProgress.percent)}%</strong>
								</div>
								<div
									style={{
										height: 8,
										borderRadius: 99,
										background: "var(--surface-2)",
										overflow: "hidden",
									}}
								>
									<div
										style={{
											height: "100%",
											width: `${Math.min(100, exportProgress.percent)}%`,
											background: "var(--accent)",
										}}
									/>
								</div>
							</div>
						) : null}

						{exportError ? (
							<div style={{ color: "var(--danger)", fontSize: 12 }}>{exportError}</div>
						) : null}

						{exportSavedPath ? (
							<div
								style={{
									padding: 12,
									borderRadius: 10,
									border: "1px solid var(--accent)",
									background: "var(--accent-soft)",
									display: "flex",
									flexDirection: "column",
									gap: 8,
								}}
							>
								<strong style={{ fontSize: 13 }}>{t("exportDoneTitle")}</strong>
								<div
									style={{ fontSize: 11, fontFamily: "var(--font-mono)", wordBreak: "break-all" }}
								>
									{exportSavedPath}
								</div>
								<div style={{ display: "flex", gap: 8 }}>
									<button
										type="button"
										className="btn btn-sm"
										onClick={() => void openInFolder(exportSavedPath)}
									>
										<FolderOpen size={14} />
										{t("showInFolder")}
									</button>
									<button
										type="button"
										className="btn btn-sm"
										onClick={() => void copySavedPath(exportSavedPath)}
									>
										{copiedPath ? <Check size={14} /> : <Copy size={14} />}
										{copiedPath ? t("copiedPath") : t("copyPath")}
									</button>
									<button
										type="button"
										className="btn btn-primary btn-sm"
										onClick={() => {
											setExportOpen(false);
											setPublishExistingPath(exportSavedPath);
											setPublishOpen(true);
										}}
									>
										<Share2 size={14} />
										{t("quickPublishBtn")}
									</button>
								</div>
							</div>
						) : null}

						<div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
							{exportBusy ? (
								<button
									type="button"
									className="btn btn-danger"
									onClick={() => exportAbortRef.current?.abort()}
								>
									{t("cancelExportBtn")}
								</button>
							) : (
								<button type="button" className="btn" onClick={() => setExportOpen(false)}>
									{t("close")}
								</button>
							)}
							<button
								type="button"
								className="btn btn-primary"
								disabled={exportBusy}
								onClick={() => void runExport()}
							>
								<Download size={14} />
								{t("exportStart")}
							</button>
						</div>
					</div>
				</div>
			) : null}

			{publishOpen ? (
				<QuickPublishModal
					t={t}
					project={project}
					existingFilePath={publishExistingPath}
					onClose={() => setPublishOpen(false)}
				/>
			) : null}
		</>
	);
}
