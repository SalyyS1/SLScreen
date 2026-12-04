import { Check, Copy, ExternalLink, Link2, Share2, Trash2, UploadCloud } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { StringKey } from "../i18n/strings";
import { formatChaptersBlock } from "../lib/compositor";
import {
	type ExportFormat,
	type ExportProgress,
	type ExportResolution,
	exportStudioProject,
} from "../lib/exporter";
import { encodeQrSvgPath } from "../lib/qrSvg";
import {
	createTempPublishPath,
	DEFAULT_PUBLISH_CONFIG,
	deletePublishedShare,
	getPublishConfig,
	listPublishedShares,
	openExternalUrl,
	publishMediaFile,
	savePublishConfig,
} from "../lib/tauriBridge";
import type {
	LitterboxExpiryId,
	PublishConfig,
	PublishedShareItem,
	PublishProviderId,
	StudioProject,
} from "../types";

interface QuickPublishModalProps {
	t: (k: StringKey) => string;
	project: StudioProject;
	existingFilePath?: string | null;
	onClose: () => void;
}

type QualityPreset = "fast720" | "hd1080" | "gif";

function formatBytes(bytes: number): string {
	if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function QuickPublishModal({
	t,
	project,
	existingFilePath,
	onClose,
}: QuickPublishModalProps) {
	const [config, setConfig] = useState<PublishConfig>(DEFAULT_PUBLISH_CONFIG);
	const [provider, setProvider] = useState<PublishProviderId>("catbox");
	const [expiry, setExpiry] = useState<LitterboxExpiryId>("24h");
	const [quality, setQuality] = useState<QualityPreset>("fast720");
	const [busyStage, setBusyStage] = useState<"idle" | "render" | "upload">("idle");
	const [progress, setProgress] = useState<ExportProgress | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [published, setPublished] = useState<PublishedShareItem | null>(null);
	const [history, setHistory] = useState<PublishedShareItem[]>([]);
	const [copiedTag, setCopiedTag] = useState<string | null>(null);

	useEffect(() => {
		void Promise.all([getPublishConfig(), listPublishedShares()]).then(([cfg, shares]) => {
			setConfig(cfg);
			setProvider(cfg.defaultProvider);
			setExpiry(cfg.litterboxExpiry);
			setHistory(shares);
		});
	}, []);

	const qrData = useMemo(
		() => (published ? encodeQrSvgPath(published.publicUrl) : null),
		[published],
	);

	const copyText = async (text: string, tag: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setCopiedTag(tag);
			setTimeout(() => setCopiedTag((cur) => (cur === tag ? null : cur)), 2000);
		} catch {
			// clipboard unavailable
		}
	};

	const runPublish = async () => {
		setError(null);
		setPublished(null);
		const nextCfg: PublishConfig = {
			...config,
			defaultProvider: provider,
			litterboxExpiry: expiry,
		};
		await savePublishConfig(nextCfg);

		try {
			let fileToUpload = existingFilePath ?? "";
			let cleanupAfter = false;

			if (!fileToUpload) {
				setBusyStage("render");
				const format: ExportFormat = quality === "gif" ? "gif" : "mp4";
				const resolution: ExportResolution = quality === "hd1080" ? 1080 : 720;
				const fps = quality === "gif" ? 15 : quality === "hd1080" ? 60 : 30;
				const bitrateMbps = quality === "hd1080" ? 12 : 5;
				const tempPath = await createTempPublishPath(format);
				setProgress({ currentFrame: 0, totalFrames: 1, percent: 0 });
				fileToUpload = await exportStudioProject(
					project,
					{
						format,
						resolution,
						fps,
						bitrateMbps,
						outputPath: tempPath,
						skipBrowserDownload: true,
					},
					setProgress,
				);
				cleanupAfter = true;
			}

			setBusyStage("upload");
			const item = await publishMediaFile(
				fileToUpload,
				project.title || "SLScreen Demo",
				provider,
				expiry,
				cleanupAfter,
			);
			setPublished(item);
			setHistory((prev) => [item, ...prev.filter((s) => s.id !== item.id)].slice(0, 50));
			void copyText(item.publicUrl, "url");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusyStage("idle");
		}
	};

	const buildSocialCopy = (item: PublishedShareItem): string => {
		const chapters = formatChaptersBlock(project.chapters);
		const lines = [item.title, item.publicUrl];
		if (chapters) {
			lines.push("", chapters);
		}
		lines.push(
			"",
			"Recorded with SLScreen (Rust + Tauri v2) - https://github.com/SalyyS1/SLScreen",
		);
		return lines.join("\n");
	};

	const busy = busyStage !== "idle";

	return (
		<div className="modal-backdrop">
			<div className="modal-card modal-card-wide">
				<div
					style={{
						display: "flex",
						alignItems: "flex-start",
						justifyContent: "space-between",
						gap: 12,
					}}
				>
					<div>
						<h3 style={{ margin: 0, fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}>
							<Share2 size={17} color="var(--accent)" />
							{t("publishModalTitle")}
						</h3>
						<p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>
							{t("publishModalSubtitle")}
						</p>
					</div>
				</div>

				<div>
					<div className="section-title" style={{ marginBottom: 6 }}>
						{t("publishProviderLabel")}
					</div>
					<div className="chip-row">
						{(
							[
								["catbox", t("providerCatbox")],
								["litterbox", t("providerLitterbox")],
								["0x0", t("providerZeroX")],
								["custom", t("providerCustom")],
							] as Array<[PublishProviderId, string]>
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								className={`chip-btn${provider === id ? " active" : ""}`}
								disabled={busy}
								onClick={() => setProvider(id)}
							>
								{label}
							</button>
						))}
					</div>
				</div>

				{provider === "litterbox" ? (
					<div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
						<span style={{ color: "var(--muted)" }}>{t("expiryLabel")}:</span>
						{(["1h", "12h", "24h", "72h"] as LitterboxExpiryId[]).map((exp) => (
							<button
								key={exp}
								type="button"
								className={`chip-btn${expiry === exp ? " active" : ""}`}
								disabled={busy}
								onClick={() => setExpiry(exp)}
							>
								{exp}
							</button>
						))}
					</div>
				) : null}

				{provider === "custom" ? (
					<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
						<input
							className="input-field"
							value={config.customEndpointUrl}
							placeholder={t("customEndpointLabel")}
							disabled={busy}
							onChange={(e) => setConfig((c) => ({ ...c, customEndpointUrl: e.target.value }))}
						/>
						<input
							className="input-field"
							value={config.customAuthHeader}
							placeholder={t("customAuthLabel")}
							disabled={busy}
							onChange={(e) => setConfig((c) => ({ ...c, customAuthHeader: e.target.value }))}
						/>
					</div>
				) : null}

				{!existingFilePath ? (
					<div>
						<div className="section-title" style={{ marginBottom: 6 }}>
							{t("publishQualityLabel")}
						</div>
						<div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
							{(
								[
									["fast720", t("publishFast720")],
									["hd1080", t("publishHd1080")],
									["gif", t("publishGifLoop")],
								] as Array<[QualityPreset, string]>
							).map(([id, label]) => (
								<button
									key={id}
									type="button"
									className={`chip-btn${quality === id ? " active" : ""}`}
									disabled={busy}
									onClick={() => setQuality(id)}
								>
									{label}
								</button>
							))}
						</div>
					</div>
				) : null}

				{busy ? (
					<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
						<div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
							<span>
								{busyStage === "render" ? t("publishingStageRender") : t("publishingStageUpload")}
							</span>
							<strong>
								{busyStage === "render" && progress ? `${Math.round(progress.percent)}%` : "..."}
							</strong>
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
									width: `${busyStage === "upload" ? 100 : Math.min(100, progress?.percent ?? 15)}%`,
									background: "var(--accent)",
									transition: "width 120ms linear",
								}}
							/>
						</div>
					</div>
				) : null}

				{error ? <div style={{ color: "var(--danger)", fontSize: 12 }}>{error}</div> : null}

				{published && qrData ? (
					<div className="publish-result-card">
						<div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
							<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
								<span className="badge-pill">{t("publishSuccessBadge")}</span>
								<span style={{ fontSize: 11, color: "var(--muted)" }}>
									{published.provider} - {published.expiresLabel} -{" "}
									{formatBytes(published.sizeBytes)}
								</span>
							</div>
							<div className="publish-url-box">
								<Link2 size={14} color="var(--accent)" style={{ flexShrink: 0 }} />
								<span
									style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
								>
									{published.publicUrl}
								</span>
							</div>
							<div className="chip-row">
								<button
									type="button"
									className="btn btn-primary btn-sm"
									onClick={() => void copyText(published.publicUrl, "url")}
								>
									{copiedTag === "url" ? <Check size={13} /> : <Copy size={13} />}
									{t("copyPublicUrl")}
								</button>
								<button
									type="button"
									className="btn btn-sm"
									onClick={() => void copyText(published.markdownSnippet, "md")}
								>
									{copiedTag === "md" ? <Check size={13} /> : <Copy size={13} />}
									{t("copyMarkdown")}
								</button>
								<button
									type="button"
									className="btn btn-sm"
									onClick={() => void copyText(buildSocialCopy(published), "social")}
								>
									{copiedTag === "social" ? <Check size={13} /> : <Copy size={13} />}
									{t("copySocialPost")}
								</button>
								<button
									type="button"
									className="btn btn-sm"
									onClick={() => void openExternalUrl(published.publicUrl)}
								>
									<ExternalLink size={13} />
									{t("openUrlBtn")}
								</button>
							</div>
							<div style={{ fontSize: 11, color: "var(--muted)" }}>{t("qrScanHint")}</div>
						</div>

						<div className="qr-box" title={published.publicUrl}>
							<svg
								width={108}
								height={108}
								viewBox={`0 0 ${qrData.size} ${qrData.size}`}
								role="img"
								aria-label={published.publicUrl}
							>
								<rect width={qrData.size} height={qrData.size} fill="#ffffff" />
								<path d={qrData.pathD} fill="#0b2232" />
							</svg>
						</div>
					</div>
				) : null}

				{history.length > 0 ? (
					<div>
						<div className="section-title" style={{ marginBottom: 6 }}>
							{t("recentSharesTitle")} ({history.length})
						</div>
						<div className="share-history-list">
							{history.slice(0, 4).map((item) => (
								<div key={item.id} className="share-history-row">
									<div style={{ minWidth: 0, flex: 1 }}>
										<div
											style={{
												fontSize: 12,
												fontWeight: 600,
												overflow: "hidden",
												textOverflow: "ellipsis",
												whiteSpace: "nowrap",
											}}
										>
											{item.title}
										</div>
										<div
											style={{
												fontSize: 11,
												fontFamily: "var(--font-mono)",
												color: "var(--muted)",
												overflow: "hidden",
												textOverflow: "ellipsis",
												whiteSpace: "nowrap",
											}}
										>
											{item.publicUrl}
										</div>
									</div>
									<div style={{ display: "flex", gap: 4 }}>
										<button
											type="button"
											className="btn btn-sm"
											onClick={() => void copyText(item.publicUrl, item.id)}
										>
											{copiedTag === item.id ? <Check size={12} /> : <Copy size={12} />}
										</button>
										<button
											type="button"
											className="btn btn-sm"
											onClick={() => {
												void deletePublishedShare(item.id);
												setHistory((prev) => prev.filter((x) => x.id !== item.id));
											}}
										>
											<Trash2 size={12} />
										</button>
									</div>
								</div>
							))}
						</div>
					</div>
				) : null}

				<div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
					<button type="button" className="btn" disabled={busy} onClick={onClose}>
						{t("close")}
					</button>
					<button
						type="button"
						className="btn btn-primary"
						disabled={busy}
						onClick={() => void runPublish()}
					>
						<UploadCloud size={15} />
						{t("publishNowBtn")}
					</button>
				</div>
			</div>
		</div>
	);
}
