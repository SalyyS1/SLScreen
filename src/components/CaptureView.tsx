import {
	Circle,
	FileVideo,
	Film,
	Monitor,
	Pause,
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
	StartRecordingRequest,
	StudioProject,
} from "../types";

interface CaptureViewProps {
	t: (k: StringKey) => string;
	inventory: CaptureInventory;
	projects: StudioProject[];
	recordingState: "idle" | "countdown" | "recording" | "paused";
	countdownSec: number;
	elapsedMs: number;
	errorText: string | null;
	onRefreshSources: () => void;
	onStartRecording: (req: StartRecordingRequest, countdown: boolean) => void;
	onPauseRecording: () => void;
	onResumeRecording: () => void;
	onStopRecording: () => void;
	onOpenProject: (project: StudioProject) => void;
	onDeleteProject: (id: string) => void;
	onImportVideo: () => void;
	onLoadSampleDemo: () => void;
	sampleBusy: boolean;
	onToggleTeleprompter: () => void;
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
	countdownSec,
	elapsedMs,
	errorText,
	onRefreshSources,
	onStartRecording,
	onPauseRecording,
	onResumeRecording,
	onStopRecording,
	onOpenProject,
	onDeleteProject,
	onImportVideo,
	onLoadSampleDemo,
	sampleBusy,
	onToggleTeleprompter,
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

	useEffect(() => {
		if (!selected && inventory.displays.length > 0) {
			setSelected(inventory.displays[0]);
		}
	}, [inventory.displays, selected]);

	const handleStart = () => {
		const target = selected ?? inventory.displays[0];
		if (!target) return;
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

	const busy = recordingState !== "idle";

	return (
		<div className="main-scroll">
			<div style={{ maxWidth: 1440, margin: "0 auto" }}>
				{recordingState !== "idle" ? (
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
										disabled={busy}
									>
										{src.thumbnailDataUrl ? (
											<img className="source-thumb" src={src.thumbnailDataUrl} alt={src.name} />
										) : (
											<div className="source-thumb">
												<Monitor size={24} />
											</div>
										)}
										<span className="source-name">{src.name}</span>
									</button>
								))}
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
						style={{ display: "flex", flexDirection: "column", gap: 12, height: "fit-content" }}
					>
						<div className="section-title">{t("captureOptions")}</div>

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
								checked={systemAudio}
								disabled={busy}
								onChange={(e) => setSystemAudio(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("microphone")}</span>
							<input
								type="checkbox"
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
								checked={webcamEnabled}
								disabled={busy}
								onChange={(e) => setWebcamEnabled(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("cursorTelemetry")}</span>
							<input
								type="checkbox"
								checked={cursorTelemetry}
								disabled={busy}
								onChange={(e) => setCursorTelemetry(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("captureKeystrokes")}</span>
							<input
								type="checkbox"
								checked={captureKeystrokes}
								disabled={busy}
								onChange={(e) => setCaptureKeystrokes(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("hideDesktopIcons")}</span>
							<input
								type="checkbox"
								checked={hideDesktopIcons}
								disabled={busy}
								onChange={(e) => setHideDesktopIcons(e.target.checked)}
							/>
						</label>

						<label className="toggle-row">
							<span>{t("countdown3s")}</span>
							<input
								type="checkbox"
								checked={countdown3s}
								disabled={busy}
								onChange={(e) => setCountdown3s(e.target.checked)}
							/>
						</label>

						<button
							type="button"
							className="btn btn-danger"
							style={{ width: "100%", padding: "11px 14px", fontSize: 14 }}
							disabled={busy || !selected}
							onClick={handleStart}
						>
							<Circle size={14} fill="currentColor" />
							{t("startRecording")}
						</button>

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
		</div>
	);
}
