import {
	Check,
	Circle,
	FileVideo,
	Film,
	FolderOpen,
	Loader2,
	Minimize2,
	Monitor,
	Pause,
	PenTool,
	Play,
	RefreshCw,
	ScrollText,
	Sparkles,
	Square,
	Trash2,
	Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { StringKey } from "../i18n/strings";
import type {
	CaptureInventory,
	CaptureSource,
	FinalizingProgress,
	StartRecordingRequest,
	StudioProject,
} from "../types";

interface CaptureViewProps {
	t: (k: StringKey) => string;
	inventory: CaptureInventory;
	projects: StudioProject[];
	recordingState: "idle" | "countdown" | "recording" | "paused" | "finalizing";
	finalizingProgress: FinalizingProgress | null;
	countdownSec: number;
	elapsedMs: number;
	errorText: string | null;
	onRefreshSources: () => void;
	onRecoverRecordings: () => void;
	onOpenRecordingsFolder: () => void;
	onStartRecording: (req: StartRecordingRequest, countdown: boolean) => void;
	onPauseRecording: () => void;
	onResumeRecording: () => void;
	onStopRecording: () => void;
	onOpenProject: (project: StudioProject) => void;
	onDeleteProject: (id: string) => void;
	onImportVideo: () => void;
	onDropVideoFile: (file: File) => void;
	onLoadSampleDemo: () => void;
	sampleBusy: boolean;
	onToggleTeleprompter: () => void;
	onOpenCompactHud: () => void;
	onToggleAnnotation: () => void;
}

function formatClock(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	const m = Math.floor(s / 60);
	const sec = s % 60;
	return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function CaptureView({
	t,
	inventory,
	projects,
	recordingState,
	finalizingProgress,
	countdownSec,
	elapsedMs,
	errorText,
	onRefreshSources,
	onRecoverRecordings,
	onOpenRecordingsFolder,
	onStartRecording,
	onPauseRecording,
	onResumeRecording,
	onStopRecording,
	onOpenProject,
	onDeleteProject,
	onImportVideo,
	onDropVideoFile,
	onLoadSampleDemo,
	sampleBusy,
	onToggleTeleprompter,
	onOpenCompactHud,
	onToggleAnnotation,
}: CaptureViewProps) {
	const [selected, setSelected] = useState<CaptureSource | null>(
		inventory.displays[0] ?? inventory.windows[0] ?? null,
	);
	const [fps, setFps] = useState<number>(60);
	const [systemAudio, setSystemAudio] = useState(true);
	const [micEnabled, setMicEnabled] = useState(false);
	const [micName, setMicName] = useState("");
	const [webcamEnabled, setWebcamEnabled] = useState(false);
	const [cursorTelemetry, setCursorTelemetry] = useState(true);
	const [captureKeystrokes, setCaptureKeystrokes] = useState(true);
	const [hideDesktopIcons, setHideDesktopIcons] = useState(false);
	const [countdown3s, setCountdown3s] = useState(true);
	const [dragOver, setDragOver] = useState(false);

	useEffect(() => {
		if (!selected && inventory.displays.length > 0) {
			setSelected(inventory.displays[0]);
		}
	}, [inventory.displays, selected]);

	const startForTarget = (target: CaptureSource) => {
		onStartRecording(
			{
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
				fps,
				captureSystemAudio: systemAudio,
				captureMic: micEnabled,
				microphoneDeviceName: micName,
				captureCursor: cursorTelemetry,
				captureKeystrokes,
				webcamEnabled,
				webcamDeviceName: "",
				hideDesktopIcons,
				preferSoftwareEncoder: false,
			},
			countdown3s,
		);
	};

	const handleStart = () => {
		const target = selected ?? inventory.displays[0];
		if (!target) return;
		startForTarget(target);
	};

	const busy = recordingState !== "idle";

	const finalizingStepLabel = (step: string): string => {
		switch (step) {
			case "stopping-capture":
				return t("finalizingStepCapture");
			case "stopping-audio":
				return t("finalizingStepAudio");
			case "flushing-video":
				return t("finalizingStepVideo");
			case "writing-mp4-index":
				return t("finalizingStepMux");
			case "importing-studio":
				return t("finalizingStepImport");
			default:
				return t("finalizingStepMux");
		}
	};

	const finalizingPct = finalizingProgress?.percent ?? 12;

	return (
		<section
			aria-label={t("tabCapture")}
			className="main-scroll"
			onDragOver={(e) => {
				e.preventDefault();
				if (!busy) setDragOver(true);
			}}
			onDragLeave={(e) => {
				if (e.currentTarget === e.target) setDragOver(false);
			}}
			onDrop={(e) => {
				e.preventDefault();
				setDragOver(false);
				if (busy) return;
				const file = e.dataTransfer.files?.[0];
				if (file && (file.type.startsWith("video/") || /\.(mp4|webm|mov|mkv)$/i.test(file.name))) {
					onDropVideoFile(file);
				}
			}}
		>
			<div style={{ maxWidth: 1440, margin: "0 auto" }}>
				{dragOver ? (
					<div
						className="card"
						style={{
							marginBottom: 14,
							borderColor: "var(--accent)",
							background: "var(--accent-soft)",
							textAlign: "center",
							fontWeight: 600,
							fontSize: 13,
						}}
					>
						{t("dropVideoHint")}
					</div>
				) : null}
				{recordingState === "finalizing" ? (
					<div className="modal-backdrop" role="dialog" aria-modal="true">
						<div className="modal-card" style={{ maxWidth: 520, gap: 14 }}>
							<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
								<Loader2 size={18} color="var(--accent)" />
								<div>
									<div style={{ fontSize: 15, fontWeight: 700 }}>{t("finalizingTitle")}</div>
									<div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
										{t("finalizingSubtitle")}
									</div>
								</div>
							</div>

							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								<div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
									<span>{finalizingStepLabel(finalizingProgress?.step ?? "stopping-capture")}</span>
									<strong style={{ fontFamily: "var(--font-mono)" }}>
										{Math.min(100, Math.round(finalizingPct))}%
									</strong>
								</div>
								<div
									style={{
										height: 9,
										borderRadius: 99,
										background: "var(--surface-2)",
										overflow: "hidden",
									}}
								>
									<div
										style={{
											height: "100%",
											width: `${Math.min(100, finalizingPct)}%`,
											background: "var(--accent)",
											transition: "width 240ms ease",
										}}
									/>
								</div>
							</div>

							<div
								style={{
									display: "grid",
									gridTemplateColumns: "repeat(4, 1fr)",
									gap: 6,
									fontSize: 11,
								}}
							>
								{[
									{ label: t("finalizingStage1"), threshold: 20 },
									{ label: t("finalizingStage2"), threshold: 50 },
									{ label: t("finalizingStage3"), threshold: 85 },
									{ label: t("finalizingStage4"), threshold: 96 },
								].map((stage, idx) => {
									const done = finalizingPct >= stage.threshold;
									return (
										<div
											key={stage.label}
											style={{
												padding: "7px 8px",
												borderRadius: 8,
												border: `1px solid ${done ? "var(--accent)" : "var(--border)"}`,
												background: done ? "var(--accent-soft)" : "var(--surface-1)",
												color: done ? "var(--text)" : "var(--muted)",
												display: "flex",
												alignItems: "center",
												gap: 5,
												fontWeight: done ? 600 : 500,
											}}
										>
											{done ? <Check size={12} color="var(--accent)" /> : <span>{idx + 1}.</span>}
											<span
												style={{
													overflow: "hidden",
													textOverflow: "ellipsis",
													whiteSpace: "nowrap",
												}}
											>
												{stage.label}
											</span>
										</div>
									);
								})}
							</div>

							<div
								style={{
									display: "flex",
									justifyContent: "space-between",
									fontSize: 11,
									color: "var(--muted)",
									fontFamily: "var(--font-mono)",
								}}
							>
								<span>{formatClock(elapsedMs)}</span>
								<span>{finalizingProgress?.elapsedSec ?? 0}s</span>
							</div>
						</div>
					</div>
				) : null}

				{recordingState !== "idle" && recordingState !== "finalizing" ? (
					<div className="rec-banner">
						<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
							<span className="rec-dot" />
							<strong>
								{recordingState === "countdown"
									? `${countdownSec}...`
									: recordingState === "paused"
										? t("pausedNow")
										: t("recordingNow")}
							</strong>
							<span style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>
								{formatClock(elapsedMs)}
							</span>
						</div>
						{recordingState !== "countdown" ? (
							<div style={{ display: "flex", gap: 8 }}>
								<button
									type="button"
									className="btn btn-sm"
									onClick={recordingState === "paused" ? onResumeRecording : onPauseRecording}
								>
									{recordingState === "paused" ? <Play size={14} /> : <Pause size={14} />}
									{recordingState === "paused" ? t("resume") : t("pause")}
								</button>
								<button type="button" className="btn btn-danger btn-sm" onClick={onStopRecording}>
									<Square size={14} />
									{t("stopAndEdit")}
								</button>
							</div>
						) : null}
					</div>
				) : null}

				{errorText ? (
					<div
						className="card"
						style={{
							marginBottom: 14,
							borderColor: "var(--danger)",
							background: "var(--danger-soft)",
							color: "var(--danger)",
							fontSize: 13,
						}}
					>
						{errorText}
					</div>
				) : null}

				<div className="capture-grid">
					<div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
						<section className="card">
							<div className="section-header">
								<span className="section-title">{t("displaysTitle")}</span>
								<div style={{ display: "flex", gap: 8 }}>
									<button
										type="button"
										className="btn btn-primary btn-sm"
										onClick={onLoadSampleDemo}
										disabled={busy || sampleBusy}
									>
										<Sparkles size={14} />
										{sampleBusy ? t("loadingDemo") : t("tryDemoTake")}
									</button>
									<button
										type="button"
										className="btn btn-sm"
										onClick={onImportVideo}
										disabled={busy}
									>
										<Upload size={14} />
										{t("importVideoBtn")}
									</button>
									<button
										type="button"
										className="btn btn-sm"
										onClick={onRefreshSources}
										disabled={busy}
									>
										<RefreshCw size={14} />
										{t("refreshSources")}
									</button>
								</div>
							</div>
							<div className="sources-grid">
								{inventory.displays.map((src) => (
									<button
										type="button"
										key={src.id}
										className={`source-tile${selected?.id === src.id ? " selected" : ""}`}
										onClick={() => setSelected(src)}
										onDoubleClick={() => {
											if (!busy) startForTarget(src);
										}}
										disabled={busy}
									>
										{src.thumbnailDataUrl ? (
											<img className="source-thumb" src={src.thumbnailDataUrl} alt={src.name} />
										) : (
											<div className="source-thumb">
												<Monitor size={24} />
											</div>
										)}
										<div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
											<span className="source-name">{src.name}</span>
											<span
												style={{
													fontSize: 10,
													fontFamily: "var(--font-mono)",
													color: "var(--muted)",
													flexShrink: 0,
												}}
											>
												{src.width}x{src.height}
											</span>
										</div>
									</button>
								))}
							</div>
							<div style={{ marginTop: 10, fontSize: 11, color: "var(--muted)" }}>
								{t("doubleClickToRecord")} - {t("hotkeyHint")}
							</div>
						</section>

						<section className="card">
							<div className="section-header">
								<span className="section-title">{t("windowsTitle")}</span>
							</div>
							{inventory.windows.length === 0 ? (
								<div style={{ fontSize: 13, color: "var(--muted)" }}>{t("noWindows")}</div>
							) : (
								<div className="sources-grid">
									{inventory.windows.map((win) => (
										<button
											type="button"
											key={win.id}
											className={`source-tile${selected?.id === win.id ? " selected" : ""}`}
											onClick={() => setSelected(win)}
											disabled={busy}
										>
											{win.thumbnailDataUrl ? (
												<img className="source-thumb" src={win.thumbnailDataUrl} alt={win.name} />
											) : (
												<div className="source-thumb">
													<Film size={22} />
												</div>
											)}
											<span className="source-name" title={win.name}>
												{win.name}
											</span>
										</button>
									))}
								</div>
							)}
						</section>

						<section className="card">
							<div className="section-header">
								<span className="section-title">{t("recentProjects")}</span>
								<div style={{ display: "flex", gap: 6 }}>
									<button
										type="button"
										className="btn btn-sm"
										onClick={onRecoverRecordings}
										disabled={busy}
									>
										<RefreshCw size={13} />
										{t("recoverRecordingsBtn")}
									</button>
									<button
										type="button"
										className="btn btn-sm"
										onClick={onOpenRecordingsFolder}
										disabled={busy}
									>
										<FolderOpen size={13} />
										{t("openRecordingsDirBtn")}
									</button>
								</div>
							</div>
							{projects.length === 0 ? (
								<div style={{ fontSize: 13, color: "var(--muted)" }}>{t("noProjectsYet")}</div>
							) : (
								<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
									{projects.map((p) => (
										<div
											key={p.id}
											style={{
												display: "flex",
												alignItems: "center",
												justifyContent: "space-between",
												padding: "10px 12px",
												borderRadius: 10,
												border: "1px solid var(--border)",
												background: "var(--surface-1)",
											}}
										>
											<div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
												<FileVideo size={16} color="var(--accent)" />
												<div style={{ minWidth: 0 }}>
													<div style={{ fontSize: 13, fontWeight: 600 }}>{p.title}</div>
													<div style={{ fontSize: 11, color: "var(--muted)" }}>
														{p.width}x{p.height} - {formatClock(p.durationMs)} -{" "}
														{p.zoomRegions.length} {t("zoomCount")}
													</div>
												</div>
											</div>
											<div style={{ display: "flex", gap: 6 }}>
												<button
													type="button"
													className="btn btn-primary btn-sm"
													onClick={() => onOpenProject(p)}
												>
													{t("openInStudio")}
												</button>
												<button
													type="button"
													className="btn btn-sm"
													onClick={() => onDeleteProject(p.id)}
													title={t("deleteProject")}
												>
													<Trash2 size={13} />
												</button>
											</div>
										</div>
									))}
								</div>
							)}
						</section>
					</div>

					<aside
						className="card"
						style={{ display: "flex", flexDirection: "column", gap: 10, height: "fit-content" }}
					>
						<button
							type="button"
							className="btn btn-danger"
							style={{ width: "100%", padding: "12px 14px", fontSize: 14 }}
							disabled={busy || !selected}
							onClick={handleStart}
						>
							<Circle size={14} fill="currentColor" />
							{t("startRecording")}
						</button>

						<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
							<button
								type="button"
								className="btn btn-primary btn-sm"
								onClick={onOpenCompactHud}
								disabled={busy}
							>
								<Minimize2 size={13} />
								{t("compactHudBtn")}
							</button>
							<button type="button" className="btn btn-sm" onClick={onToggleAnnotation}>
								<PenTool size={13} />
								{t("annotateBtn")}
							</button>
						</div>

						<div className="section-title" style={{ marginTop: 4 }}>
							{t("captureOptions")}
						</div>

						<div className="toggle-row">
							<span>{t("fpsLabel")}</span>
							<div className="chip-row">
								{[30, 60].map((v) => (
									<button
										key={v}
										type="button"
										className={`chip-btn${fps === v ? " active" : ""}`}
										onClick={() => setFps(v)}
										disabled={busy}
									>
										{v} FPS
									</button>
								))}
							</div>
						</div>

						<label className="toggle-row">
							<span>{t("systemAudio")}</span>
							<input
								type="checkbox"
								className="switch-pill"
								checked={systemAudio}
								disabled={busy}
								onChange={(e) => setSystemAudio(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("microphone")}</span>
							<input
								type="checkbox"
								className="switch-pill"
								checked={micEnabled}
								disabled={busy}
								onChange={(e) => setMicEnabled(e.target.checked)}
							/>
						</label>

						{micEnabled ? (
							<select
								className="select-field"
								value={micName}
								disabled={busy}
								onChange={(e) => setMicName(e.target.value)}
							>
								<option value="">{t("defaultMic")}</option>
								{inventory.microphones.map((m) => (
									<option key={m.id} value={m.name}>
										{m.name}
									</option>
								))}
							</select>
						) : null}

						<label className="toggle-row">
							<span>{t("webcam")}</span>
							<input
								type="checkbox"
								className="switch-pill"
								checked={webcamEnabled}
								disabled={busy}
								onChange={(e) => setWebcamEnabled(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("cursorTelemetry")}</span>
							<input
								type="checkbox"
								className="switch-pill"
								checked={cursorTelemetry}
								disabled={busy}
								onChange={(e) => setCursorTelemetry(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("captureKeystrokes")}</span>
							<input
								type="checkbox"
								className="switch-pill"
								checked={captureKeystrokes}
								disabled={busy}
								onChange={(e) => setCaptureKeystrokes(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("hideDesktopIcons")}</span>
							<input
								type="checkbox"
								className="switch-pill"
								checked={hideDesktopIcons}
								disabled={busy}
								onChange={(e) => setHideDesktopIcons(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("countdown3s")}</span>
							<input
								type="checkbox"
								className="switch-pill"
								checked={countdown3s}
								disabled={busy}
								onChange={(e) => setCountdown3s(e.target.checked)}
							/>
						</label>

						<button
							type="button"
							className="btn"
							style={{ width: "100%" }}
							onClick={onToggleTeleprompter}
						>
							<ScrollText size={15} />
							{t("teleprompterBtn")}
						</button>
					</aside>
				</div>
			</div>
		</section>
	);
}
