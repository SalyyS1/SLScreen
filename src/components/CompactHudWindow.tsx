import {
	ArrowUpRight,
	Circle,
	GripVertical,
	Hash,
	Highlighter,
	Loader2,
	Maximize2,
	Mic,
	MicOff,
	Monitor,
	MousePointer2,
	MousePointerClick,
	Pause,
	PenTool,
	Play,
	ScrollText,
	Sparkles,
	Square,
	StickyNote,
	Trash2,
	Undo2,
	Volume2,
	VolumeX,
	X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { StringKey } from "../i18n/strings";
import {
	closeAnnotationMode,
	emitAnnotationCommand,
	exitHudMode,
	getCaptureInventory,
	isRecordingNow,
	listenAnnotationVisibility,
	listenQuickRecordTrigger,
	listenRecordingStatus,
	pauseRecording,
	resumeRecording,
	setAnnotationClickThrough,
	setCaptureExcluded,
	startRecording,
	stopRecording,
	toggleAnnotationMode,
	toggleTeleprompterWindow,
} from "../lib/tauriBridge";
import type { AnnotationToolId, CaptureInventory, CaptureSource } from "../types";

const DRAW_COLORS = ["#4dc0d4", "#2f8fa3", "#8ad8e6", "#e3eff3", "#7c9aa6", "#c97a7e"];

interface CompactHudWindowProps {
	t: (k: StringKey) => string;
}

function formatClock(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	const m = Math.floor(s / 60);
	const sec = s % 60;
	return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function CompactHudWindow({ t }: CompactHudWindowProps) {
	const [inventory, setInventory] = useState<CaptureInventory>({
		displays: [],
		windows: [],
		microphones: [],
	});
	const [selected, setSelected] = useState<CaptureSource | null>(null);
	const [sourceDrawerOpen, setSourceDrawerOpen] = useState(false);

	const [systemAudio, setSystemAudio] = useState(true);
	const [micEnabled, setMicEnabled] = useState(false);
	const [cursorZoom, setCursorZoom] = useState(true);

	const [recState, setRecState] = useState<"idle" | "recording" | "paused" | "finalizing">("idle");
	const [elapsedMs, setElapsedMs] = useState(0);
	const [finalPct, setFinalPct] = useState(12);
	const [finalStep, setFinalStep] = useState("stopping-capture");
	const [hudError, setHudError] = useState<string | null>(null);

	const [drawOpen, setDrawOpen] = useState(false);
	const [passthrough, setPassthrough] = useState(false);
	const [activeTool, setActiveTool] = useState<AnnotationToolId>("pen");
	const [activeColor, setActiveColor] = useState(DRAW_COLORS[0]);

	useEffect(() => {
		document.documentElement.setAttribute("data-overlay", "true");
		void setCaptureExcluded(true);

		void Promise.all([getCaptureInventory(), isRecordingNow()]).then(([inv, recording]) => {
			setInventory(inv);
			setSelected(inv.displays[0] ?? inv.windows[0] ?? null);
			if (recording) setRecState("recording");
		});

		let unlistenStatus: (() => void) | null = null;
		let unlistenAnn: (() => void) | null = null;
		let unlistenQuickRec: (() => void) | null = null;

		void listenQuickRecordTrigger(() => {
			setRecState((cur) => {
				if (cur === "idle") {
					setTimeout(() => {
						const btn = document.querySelector<HTMLButtonElement>(".hud-rec-btn");
						btn?.click();
					}, 120);
				}
				return cur;
			});
		}).then((fn) => {
			unlistenQuickRec = fn;
		});

		void listenRecordingStatus((ev) => {
			if (ev.state === "recording") {
				setRecState("recording");
				if (ev.elapsedMs > 0) setElapsedMs(ev.elapsedMs);
			} else if (ev.state === "paused") {
				setRecState("paused");
				if (ev.elapsedMs > 0) setElapsedMs(ev.elapsedMs);
			} else if (ev.state === "finalizing") {
				setRecState("finalizing");
				if (ev.step) setFinalStep(ev.step);
				if (typeof ev.percent === "number") {
					setFinalPct((prev) => Math.max(prev, ev.percent ?? prev));
				}
			} else if (ev.state === "stopped") {
				setRecState("idle");
				setElapsedMs(0);
				setFinalPct(12);
			} else if (ev.state === "warning" && ev.message) {
				setHudError(ev.message);
			}
		}).then((fn) => {
			unlistenStatus = fn;
		});

		void listenAnnotationVisibility((vis) => {
			setDrawOpen(vis.open);
			setPassthrough(vis.passthrough);
		}).then((fn) => {
			unlistenAnn = fn;
		});

		return () => {
			document.documentElement.removeAttribute("data-overlay");
			unlistenStatus?.();
			unlistenAnn?.();
			unlistenQuickRec?.();
		};
	}, []);

	const handleStart = async () => {
		const target = selected ?? inventory.displays[0] ?? inventory.windows[0];
		if (!target) return;
		setHudError(null);
		setSourceDrawerOpen(false);
		try {
			await startRecording({
				sourceType: target.sourceType,
				sourceId: target.id,
				sourceName: target.name,
				displayId: target.displayId,
				windowHandle: target.windowHandle,
				bounds: {
					x: target.x,
					y: target.y,
					width: target.width,
					height: target.height,
				},
				fps: 60,
				captureSystemAudio: systemAudio,
				captureMic: micEnabled,
				microphoneDeviceName: "",
				captureCursor: cursorZoom,
				captureKeystrokes: true,
				webcamEnabled: false,
				webcamDeviceName: "",
				hideDesktopIcons: false,
				preferSoftwareEncoder: false,
			});
			setRecState("recording");
			setElapsedMs(0);
		} catch (err) {
			setHudError(err instanceof Error ? err.message : String(err));
		}
	};

	const handleStop = async () => {
		setHudError(null);
		setRecState("finalizing");
		setFinalPct(10);
		setFinalStep("stopping-capture");
		try {
			await stopRecording();
		} catch (err) {
			setRecState("idle");
			setHudError(err instanceof Error ? err.message : String(err));
		}
	};

	const selectTool = (tool: AnnotationToolId) => {
		setActiveTool(tool);
		if (passthrough) {
			void setAnnotationClickThrough(false);
		}
		void emitAnnotationCommand({ type: "tool", tool });
	};

	const selectColor = (color: string) => {
		setActiveColor(color);
		void emitAnnotationCommand({ type: "color", color });
	};

	const finalLabel = () => {
		switch (finalStep) {
			case "stopping-audio":
				return t("finalizingStepAudio");
			case "flushing-video":
				return t("finalizingStepVideo");
			case "writing-mp4-index":
				return t("finalizingStepMux");
			case "importing-studio":
				return t("finalizingStepImport");
			default:
				return t("finalizingStepCapture");
		}
	};

	const allSources = [...inventory.displays, ...inventory.windows.slice(0, 4)];

	return (
		<div className="hud-root">
			{drawOpen ? (
				<div className="hud-subbar">
					<div className="hud-tool-group">
						{(
							[
								["pen", PenTool, t("hudToolPen")],
								["highlighter", Highlighter, t("hudToolHighlighter")],
								["arrow", ArrowUpRight, t("hudToolArrow")],
								["rect", Square, t("hudToolRect")],
								["step", Hash, t("hudToolStep")],
								["note", StickyNote, t("hudToolNote")],
								["laser", Sparkles, t("hudToolLaser")],
							] as Array<[AnnotationToolId, typeof PenTool, string]>
						).map(([id, Icon, label]) => (
							<button
								key={id}
								type="button"
								className={`hud-icon-btn${activeTool === id && !passthrough ? " active" : ""}`}
								onClick={() => selectTool(id)}
								title={label}
							>
								<Icon size={13} />
								<span>{label}</span>
							</button>
						))}
					</div>

					<div className="hud-divider" />

					<div className="hud-color-group">
						{DRAW_COLORS.map((hex) => (
							<button
								key={hex}
								type="button"
								className={`hud-color-dot${activeColor === hex ? " active" : ""}`}
								style={{ background: hex }}
								onClick={() => selectColor(hex)}
								title={hex}
							/>
						))}
					</div>

					<div className="hud-divider" />

					<button
						type="button"
						className={`hud-icon-btn${passthrough ? " active" : ""}`}
						onClick={() => void setAnnotationClickThrough(!passthrough)}
						title={t("hudPassthrough")}
					>
						<MousePointer2 size={13} />
						<span>{passthrough ? t("hudPassActive") : t("hudDrawingActive")}</span>
					</button>

					<button
						type="button"
						className="hud-icon-btn"
						onClick={() => void emitAnnotationCommand({ type: "undo" })}
						title={t("undo")}
					>
						<Undo2 size={13} />
					</button>
					<button
						type="button"
						className="hud-icon-btn"
						onClick={() => void emitAnnotationCommand({ type: "clear" })}
						title={t("hudClearAll")}
					>
						<Trash2 size={13} />
					</button>
					<button
						type="button"
						className="hud-icon-btn"
						onClick={() => void closeAnnotationMode()}
						title={t("hudCloseDraw")}
					>
						<X size={13} />
					</button>
				</div>
			) : sourceDrawerOpen && recState === "idle" ? (
				<div className="hud-subbar">
					{allSources.map((src) => (
						<button
							key={src.id}
							type="button"
							className={`hud-icon-btn${selected?.id === src.id ? " active" : ""}`}
							onClick={() => {
								setSelected(src);
								setSourceDrawerOpen(false);
							}}
						>
							<Monitor size={12} />
							<span style={{ maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis" }}>
								{src.name}
							</span>
						</button>
					))}
				</div>
			) : hudError ? (
				<div className="hud-subbar" style={{ borderColor: "var(--danger)", color: "#ffd9de" }}>
					<span style={{ fontSize: 11 }}>{hudError}</span>
					<button type="button" className="hud-icon-btn" onClick={() => setHudError(null)}>
						<X size={12} />
					</button>
				</div>
			) : (
				<div style={{ height: 34 }} />
			)}

			<div className="hud-pill">
				<div className="hud-drag-grip" data-tauri-drag-region title="Drag">
					<GripVertical size={14} data-tauri-drag-region />
				</div>

				{recState === "finalizing" ? (
					<div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, paddingRight: 8 }}>
						<Loader2 size={15} color="#3ba7ba" />
						<span
							style={{
								fontSize: 12,
								color: "#e3eff3",
								whiteSpace: "nowrap",
								overflow: "hidden",
								textOverflow: "ellipsis",
							}}
						>
							{finalLabel()}
						</span>
						<div className="hud-progress-track">
							<div className="hud-progress-fill" style={{ width: `${Math.min(100, finalPct)}%` }} />
						</div>
						<strong style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "#3ba7ba" }}>
							{Math.round(finalPct)}%
						</strong>
					</div>
				) : recState === "idle" ? (
					<>
						<button
							type="button"
							className={`hud-icon-btn${sourceDrawerOpen ? " active" : ""}`}
							onClick={() => setSourceDrawerOpen((v) => !v)}
							title={selected?.name ?? t("hudSource")}
						>
							<Monitor size={14} />
							<span style={{ maxWidth: 115, overflow: "hidden", textOverflow: "ellipsis" }}>
								{selected?.name ?? t("hudSource")}
							</span>
						</button>

						<div className="hud-divider" />

						<button
							type="button"
							className={`hud-icon-btn${systemAudio ? " active" : ""}`}
							onClick={() => setSystemAudio((v) => !v)}
							title={t("systemAudio")}
						>
							{systemAudio ? <Volume2 size={14} /> : <VolumeX size={14} />}
						</button>

						<button
							type="button"
							className={`hud-icon-btn${micEnabled ? " active" : ""}`}
							onClick={() => setMicEnabled((v) => !v)}
							title={t("microphone")}
						>
							{micEnabled ? <Mic size={14} /> : <MicOff size={14} />}
						</button>

						<button
							type="button"
							className={`hud-icon-btn${cursorZoom ? " active" : ""}`}
							onClick={() => setCursorZoom((v) => !v)}
							title={t("cursorTelemetry")}
						>
							<MousePointerClick size={14} />
						</button>

						<div className="hud-divider" />

						<button type="button" className="hud-rec-btn" onClick={() => void handleStart()}>
							<Circle size={12} fill="currentColor" />
							{t("hudRecord")}
						</button>

						<button
							type="button"
							className={`hud-icon-btn${drawOpen ? " active" : ""}`}
							onClick={() => void toggleAnnotationMode()}
							title={t("hudDrawOpen")}
						>
							<PenTool size={14} />
						</button>

						<button
							type="button"
							className="hud-icon-btn"
							onClick={() => void toggleTeleprompterWindow()}
							title={t("teleprompterBtn")}
						>
							<ScrollText size={14} />
						</button>

						<button
							type="button"
							className="hud-icon-btn"
							onClick={() => void exitHudMode(true)}
							title={t("hudExpandStudio")}
						>
							<Maximize2 size={14} />
							<span>{t("hudExpandStudio")}</span>
						</button>
					</>
				) : (
					<>
						<div style={{ display: "flex", alignItems: "center", gap: 7, padding: "0 4px" }}>
							<span
								className="rec-dot"
								style={{ background: recState === "paused" ? "#7c9aa6" : "#c9656b" }}
							/>
							<span
								style={{
									fontFamily: "var(--font-mono)",
									fontWeight: 700,
									fontSize: 13,
									color: "#ffffff",
									minWidth: 44,
								}}
							>
								{formatClock(elapsedMs)}
							</span>
						</div>

						<div className="hud-divider" />

						<button
							type="button"
							className="hud-icon-btn"
							onClick={() => {
								if (recState === "paused") {
									void resumeRecording();
									setRecState("recording");
								} else {
									void pauseRecording();
									setRecState("paused");
								}
							}}
							title={recState === "paused" ? t("resume") : t("pause")}
						>
							{recState === "paused" ? <Play size={14} /> : <Pause size={14} />}
							<span>{recState === "paused" ? t("resume") : t("pause")}</span>
						</button>

						<button
							type="button"
							className={`hud-icon-btn${drawOpen ? " active" : ""}`}
							onClick={() => void toggleAnnotationMode()}
							title={t("hudDrawOpen")}
						>
							<PenTool size={14} />
							<span>{t("annotateBtn")}</span>
						</button>

						<button
							type="button"
							className="hud-icon-btn"
							onClick={() => void toggleTeleprompterWindow()}
							title={t("teleprompterBtn")}
						>
							<ScrollText size={14} />
						</button>

						<div className="hud-divider" />

						<button
							type="button"
							className="hud-rec-btn stopping"
							onClick={() => void handleStop()}
						>
							<Square size={12} fill="currentColor" />
							{t("stopAndEdit")}
						</button>
					</>
				)}
			</div>
		</div>
	);
}
