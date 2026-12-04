import { ArrayBufferTarget, Muxer, StreamTarget } from "mp4-muxer";
import type { StudioProject } from "../types";
import { evaluateSpeedAt, renderStudioFrame, resolveOutputDimensions } from "./compositor";
import { GifLoopEncoder } from "./gifEncoder";
import {
	ensureMediaServerReady,
	exportAbort,
	exportBegin,
	exportChunk,
	exportFinish,
	exportWriteAt,
	isTauriRuntime,
	mediaFileUrl,
} from "./tauriBridge";

export type ExportFormat = "mp4" | "gif";
export type ExportResolution = 720 | 1080;

export interface ExportOptions {
	format: ExportFormat;
	resolution: ExportResolution;
	fps: number;
	bitrateMbps: number;
	outputPath: string;
	skipBrowserDownload?: boolean;
}

export interface ExportProgress {
	currentFrame: number;
	totalFrames: number;
	percent: number;
}

function uint8ToBase64(bytes: Uint8Array): string {
	let binary = "";
	const step = 0x8000;
	for (let i = 0; i < bytes.length; i += step) {
		binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + step, bytes.length)));
	}
	return btoa(binary);
}

async function writeBytesToTarget(
	bytes: Uint8Array,
	outputPath: string,
	skipBrowserDownload = false,
): Promise<string> {
	if (!isTauriRuntime()) {
		if (!skipBrowserDownload) {
			const copy = new Uint8Array(bytes.byteLength);
			copy.set(bytes);
			const blob = new Blob([copy], {
				type: outputPath.endsWith(".gif") ? "image/gif" : "video/mp4",
			});
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = outputPath.split(/[/\\]/).pop() ?? "SLScreen-export";
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 5000);
		}
		return outputPath;
	}

	const exportId = await exportBegin(outputPath);
	try {
		const CHUNK = 512 * 1024;
		for (let offset = 0; offset < bytes.length; offset += CHUNK) {
			const slice = bytes.subarray(offset, Math.min(bytes.length, offset + CHUNK));
			await exportChunk(exportId, uint8ToBase64(slice));
		}
		return await exportFinish(exportId);
	} catch (err) {
		await exportAbort(exportId).catch(() => {});
		throw err;
	}
}

export function resolveSafeMediaDurationMs(
	project: StudioProject,
	reportedDurationSec: number,
): number | null {
	const telemetryMs =
		project.cursorSamples.length > 0
			? project.cursorSamples[project.cursorSamples.length - 1].tMs
			: 0;
	if (telemetryMs > project.durationMs + 500) {
		return Math.round(telemetryMs);
	}
	if (!Number.isFinite(reportedDurationSec) || reportedDurationSec <= 0.5) {
		return null;
	}
	const reportedMs = Math.round(reportedDurationSec * 1000);
	if (project.cursorSamples.length > 0) {
		const minAllowed = Math.max(telemetryMs, Math.round(project.durationMs * 0.8));
		if (reportedMs < minAllowed) {
			return null;
		}
		if (Math.abs(reportedMs - project.durationMs) > 400) {
			return reportedMs;
		}
		return null;
	}
	if (reportedMs > project.durationMs + 400) {
		return reportedMs;
	}
	if (reportedMs >= 2000 && Math.abs(reportedMs - project.durationMs) > 400) {
		return reportedMs;
	}
	if (project.durationMs <= 10_500 && Math.abs(reportedMs - project.durationMs) > 400) {
		return reportedMs;
	}
	return null;
}

function seekVideo(
	video: HTMLVideoElement,
	timeSec: number,
	expectedDurationSec: number,
): Promise<void> {
	return new Promise((resolve) => {
		const hasReliableDuration =
			Number.isFinite(video.duration) &&
			video.duration > 0 &&
			video.duration >= expectedDurationSec * 0.9;
		const target = hasReliableDuration
			? Math.max(0, Math.min(video.duration - 0.005, timeSec))
			: Math.max(0, timeSec);
		if (Math.abs(video.currentTime - target) < 0.004 && video.readyState >= 2 && !video.seeking) {
			resolve();
			return;
		}
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timeoutId);
			clearInterval(pollId);
			video.removeEventListener("seeked", finish);
			video.removeEventListener("error", finish);
			resolve();
		};
		const timeoutId = setTimeout(finish, 750);
		const pollId = setInterval(() => {
			if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - target) < 0.08) {
				finish();
			}
		}, 25);
		video.addEventListener("seeked", finish, { once: true });
		video.addEventListener("error", finish, { once: true });
		try {
			video.currentTime = target;
		} catch {
			finish();
		}
	});
}

async function loadVideoElement(src: string): Promise<HTMLVideoElement> {
	const video = document.createElement("video");
	video.crossOrigin = "anonymous";
	video.muted = true;
	video.playsInline = true;
	video.preload = "auto";
	video.src = src;
	await new Promise<void>((resolve, reject) => {
		let settled = false;
		const cleanup = () => {
			clearTimeout(timer);
			video.removeEventListener("loadeddata", onReady);
			video.removeEventListener("canplay", onReady);
			video.removeEventListener("error", onErr);
		};
		const onReady = () => {
			if (settled) return;
			settled = true;
			cleanup();
			resolve();
		};
		const onErr = () => {
			if (settled) return;
			settled = true;
			cleanup();
			reject(new Error("Could not decode source video. Check the file in Videos/SLScreen."));
		};
		const timer = setTimeout(() => {
			if (video.readyState >= 2) {
				onReady();
			} else {
				onErr();
			}
		}, 15_000);
		video.addEventListener("loadeddata", onReady, { once: true });
		video.addEventListener("canplay", onReady, { once: true });
		video.addEventListener("error", onErr, { once: true });
	});
	return video;
}

interface PreparedEncodedAudio {
	muxerCodec: "aac" | "opus";
	sampleRate: number;
	numberOfChannels: number;
	chunks: Array<{ chunk: EncodedAudioChunk; meta?: EncodedAudioChunkMetadata }>;
}

async function tryPrepareEncodedAudio(
	srcUrl: string,
	project: StudioProject,
	timestamps: number[],
	fps: number,
	signal?: AbortSignal,
): Promise<PreparedEncodedAudio | null> {
	if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") {
		return null;
	}
	const AudioCtxCtor =
		typeof AudioContext !== "undefined"
			? AudioContext
			: (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!AudioCtxCtor) return null;

	try {
		try {
			const headResp = await fetch(srcUrl, { method: "HEAD", signal });
			const lenHdr = headResp.headers.get("content-length");
			if (lenHdr && Number(lenHdr) > 250 * 1024 * 1024) {
				return null;
			}
		} catch {
			// proceed to GET if HEAD is unsupported (e.g. blob URL)
		}

		const resp = await fetch(srcUrl, { signal });
		if (!resp.ok) return null;
		const arrayBuf = await resp.arrayBuffer();
		if (signal?.aborted || arrayBuf.byteLength === 0) return null;

		const audioCtx = new AudioCtxCtor();
		let decoded: AudioBuffer;
		try {
			decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
		} finally {
			void audioCtx.close().catch(() => {});
		}

		const sampleRate = decoded.sampleRate;
		const numberOfChannels = Math.min(2, Math.max(1, decoded.numberOfChannels));
		const candidates: Array<{ encoderCodec: string; muxerCodec: "aac" | "opus" }> = [
			{ encoderCodec: "mp4a.40.2", muxerCodec: "aac" },
			{ encoderCodec: "opus", muxerCodec: "opus" },
		];

		let chosen: { encoderCodec: string; muxerCodec: "aac" | "opus" } | null = null;
		for (const cand of candidates) {
			const res = await AudioEncoder.isConfigSupported({
				codec: cand.encoderCodec,
				sampleRate,
				numberOfChannels,
				bitrate: 128_000,
			}).catch(() => ({ supported: false }));
			if (res.supported) {
				chosen = cand;
				break;
			}
		}
		if (!chosen) return null;

		const totalDurationSec = timestamps.length / Math.max(1, fps);
		const totalOutputFrames = Math.max(1, Math.round(totalDurationSec * sampleRate));
		const sourceChannels: Float32Array[] = [];
		for (let c = 0; c < numberOfChannels; c++) {
			sourceChannels.push(decoded.getChannelData(c));
		}

		const chunks: Array<{ chunk: EncodedAudioChunk; meta?: EncodedAudioChunkMetadata }> = [];
		let audioEncErr: Error | null = null;
		const audioEncoder = new AudioEncoder({
			output: (chunk, meta) => {
				chunks.push({ chunk, meta });
			},
			error: (e) => {
				audioEncErr = e instanceof Error ? e : new Error(String(e));
			},
		});
		audioEncoder.configure({
			codec: chosen.encoderCodec,
			sampleRate,
			numberOfChannels,
			bitrate: 128_000,
		});

		const CHUNK_FRAMES = 1024;
		const srcLen = decoded.length;
		const hasSpeedRegions = project.speedRegions.length > 0;
		const trimStartSec = Math.max(0, project.trimStartMs / 1000);

		for (let offset = 0; offset < totalOutputFrames; offset += CHUNK_FRAMES) {
			if (signal?.aborted || audioEncErr) break;
			const frameCount = Math.min(CHUNK_FRAMES, totalOutputFrames - offset);
			const planar = new Float32Array(frameCount * numberOfChannels);

			if (!hasSpeedRegions) {
				const srcBase = Math.floor(trimStartSec * sampleRate) + offset;
				for (let c = 0; c < numberOfChannels; c++) {
					const src = sourceChannels[c];
					const dstOffset = c * frameCount;
					if (srcBase < srcLen) {
						const avail = Math.min(frameCount, srcLen - srcBase);
						if (avail > 0) {
							planar.set(src.subarray(srcBase, srcBase + avail), dstOffset);
						}
					}
				}
			} else {
				for (let i = 0; i < frameCount; i++) {
					const outSec = (offset + i) / sampleRate;
					const exactFrame = outSec * fps;
					const frameIdx = Math.min(timestamps.length - 1, Math.max(0, Math.floor(exactFrame)));
					const frac = exactFrame - frameIdx;
					const baseMs = timestamps[frameIdx];
					const nextMs = timestamps[Math.min(timestamps.length - 1, frameIdx + 1)];
					const srcSec = (baseMs + (nextMs - baseMs) * frac) / 1000;
					const srcSampleIdx = Math.floor(srcSec * sampleRate);
					if (srcSampleIdx >= 0 && srcSampleIdx < srcLen) {
						for (let c = 0; c < numberOfChannels; c++) {
							planar[c * frameCount + i] = sourceChannels[c][srcSampleIdx];
						}
					}
				}
			}

			const audioData = new AudioData({
				format: "f32-planar",
				sampleRate,
				numberOfFrames: frameCount,
				numberOfChannels,
				timestamp: Math.round((offset / sampleRate) * 1_000_000),
				data: planar,
			});
			audioEncoder.encode(audioData);
			audioData.close();

			if ((offset / CHUNK_FRAMES) % 64 === 0) {
				await new Promise((r) => setTimeout(r, 0));
			}
		}

		if (signal?.aborted || audioEncErr) {
			audioEncoder.close();
			return null;
		}

		await audioEncoder.flush();
		audioEncoder.close();
		if (chunks.length === 0) return null;

		return {
			muxerCodec: chosen.muxerCodec,
			sampleRate,
			numberOfChannels,
			chunks,
		};
	} catch {
		return null;
	}
}

export function buildExportTimelineSamples(project: StudioProject, fps: number): number[] {
	const startMs = Math.max(0, project.trimStartMs);
	const endMs = Math.max(startMs + 200, project.trimEndMs || project.durationMs);
	const stepMs = 1000 / Math.max(5, fps);
	const timestamps: number[] = [];
	let cursorMs = startMs;
	while (cursorMs < endMs && timestamps.length < 108_000) {
		timestamps.push(cursorMs);
		const rate = evaluateSpeedAt(project.speedRegions, cursorMs);
		cursorMs += stepMs * rate;
	}
	return timestamps.length > 0 ? timestamps : [startMs];
}

export async function exportStudioProject(
	project: StudioProject,
	options: ExportOptions,
	onProgress: (p: ExportProgress) => void,
	signal?: AbortSignal,
): Promise<string> {
	await ensureMediaServerReady();
	const srcUrl = mediaFileUrl(project.videoPath);
	const video = await loadVideoElement(srcUrl);
	const srcW = video.videoWidth || project.width || 1920;
	const srcH = video.videoHeight || project.height || 1080;
	const expectedDurationSec = Math.max(
		0.5,
		(project.trimEndMs || project.durationMs || 1000) / 1000,
	);

	const dims = resolveOutputDimensions(
		project.appearance.aspectRatio,
		options.format === "gif" ? Math.min(options.resolution, 540) : options.resolution,
	);
	const canvas = document.createElement("canvas");
	canvas.width = dims.width;
	canvas.height = dims.height;
	const ctx = canvas.getContext("2d", { willReadFrequently: options.format === "gif" });
	if (!ctx) throw new Error("2D canvas context unavailable.");

	const timestamps = buildExportTimelineSamples(project, options.fps);
	const totalFrames = timestamps.length;

	if (options.format === "gif") {
		const gif = new GifLoopEncoder(dims.width, dims.height, true);
		const delayMs = Math.round(1000 / options.fps);
		for (let i = 0; i < totalFrames; i++) {
			if (signal?.aborted) throw new Error("Export cancelled");
			await seekVideo(video, timestamps[i] / 1000, expectedDurationSec);
			renderStudioFrame(ctx, video, srcW, srcH, project, timestamps[i], dims.width, dims.height);
			const img = ctx.getImageData(0, 0, dims.width, dims.height);
			gif.addFrame(img.data, delayMs);
			onProgress({
				currentFrame: i + 1,
				totalFrames,
				percent: ((i + 1) / totalFrames) * 100,
			});
			if (i % 4 === 0) {
				await new Promise((r) => setTimeout(r, 0));
			}
		}
		const bytes = gif.finish();
		return writeBytesToTarget(bytes, options.outputPath, options.skipBrowserDownload);
	}

	if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
		throw new Error("WebCodecs VideoEncoder is not available in this WebView runtime.");
	}

	const preparedAudio = await tryPrepareEncodedAudio(
		srcUrl,
		project,
		timestamps,
		options.fps,
		signal,
	);
	if (signal?.aborted) throw new Error("Export cancelled");

	const useDiskStream = isTauriRuntime();
	let exportId: string | null = null;
	let writeChain = Promise.resolve();
	let writeErr: Error | null = null;

	const muxerAudioOption = preparedAudio
		? {
				codec: preparedAudio.muxerCodec,
				numberOfChannels: preparedAudio.numberOfChannels,
				sampleRate: preparedAudio.sampleRate,
			}
		: undefined;

	let streamMuxer: Muxer<StreamTarget> | null = null;
	let memTarget: ArrayBufferTarget | null = null;
	let memMuxer: Muxer<ArrayBufferTarget> | null = null;

	if (useDiskStream) {
		exportId = await exportBegin(options.outputPath);
		const activeExportId = exportId;
		const streamTarget = new StreamTarget({
			chunked: true,
			chunkSize: 4 * 1024 * 1024,
			onData: (data, position) => {
				const copy = new Uint8Array(data.byteLength);
				copy.set(data);
				const b64 = uint8ToBase64(copy);
				writeChain = writeChain
					.then(() => exportWriteAt(activeExportId, position, b64).then(() => {}))
					.catch((e) => {
						writeErr = e instanceof Error ? e : new Error(String(e));
					});
			},
		});
		streamMuxer = new Muxer({
			target: streamTarget,
			video: {
				codec: "avc",
				width: dims.width,
				height: dims.height,
			},
			audio: muxerAudioOption,
			fastStart:
				totalFrames <= 36_000
					? {
							expectedVideoChunks: totalFrames + 64,
							...(preparedAudio ? { expectedAudioChunks: preparedAudio.chunks.length + 16 } : {}),
						}
					: "fragmented",
		});
	} else {
		memTarget = new ArrayBufferTarget();
		memMuxer = new Muxer({
			target: memTarget,
			video: {
				codec: "avc",
				width: dims.width,
				height: dims.height,
			},
			audio: muxerAudioOption,
			fastStart: "in-memory",
		});
	}

	const addVideoChunk = (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => {
		if (streamMuxer) streamMuxer.addVideoChunk(chunk, meta);
		else memMuxer?.addVideoChunk(chunk, meta);
	};

	const addAudioChunk = (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => {
		if (streamMuxer) streamMuxer.addAudioChunk(chunk, meta);
		else memMuxer?.addAudioChunk(chunk, meta);
	};

	let codec = "avc1.64002a";
	const testCfg: VideoEncoderConfig = {
		codec,
		width: dims.width,
		height: dims.height,
		bitrate: Math.round(options.bitrateMbps * 1_000_000),
		framerate: options.fps,
	};
	const support = await VideoEncoder.isConfigSupported(testCfg);
	if (!support.supported) {
		codec = "avc1.42001f";
	}

	let encoderError: Error | null = null;
	const encoder = new VideoEncoder({
		output: (chunk, meta) => addVideoChunk(chunk, meta),
		error: (e) => {
			encoderError = e instanceof Error ? e : new Error(String(e));
		},
	});
	encoder.configure({
		codec,
		width: dims.width,
		height: dims.height,
		bitrate: Math.round(options.bitrateMbps * 1_000_000),
		framerate: options.fps,
	});

	try {
		if (preparedAudio) {
			for (const item of preparedAudio.chunks) {
				addAudioChunk(item.chunk, item.meta);
			}
		}

		const frameDurationUs = Math.round(1_000_000 / options.fps);
		for (let i = 0; i < totalFrames; i++) {
			if (signal?.aborted) {
				throw new Error("Export cancelled");
			}
			if (encoderError) throw encoderError;
			if (writeErr) throw writeErr;

			await seekVideo(video, timestamps[i] / 1000, expectedDurationSec);
			renderStudioFrame(ctx, video, srcW, srcH, project, timestamps[i], dims.width, dims.height);

			const frame = new VideoFrame(canvas, {
				timestamp: i * frameDurationUs,
				duration: frameDurationUs,
			});
			encoder.encode(frame, { keyFrame: i % Math.max(1, options.fps * 2) === 0 });
			frame.close();

			while (encoder.encodeQueueSize > 8) {
				await new Promise((r) => setTimeout(r, 8));
			}
			if (useDiskStream && i % 60 === 59) {
				await writeChain;
				if (writeErr) throw writeErr;
			}
			onProgress({
				currentFrame: i + 1,
				totalFrames,
				percent: ((i + 1) / totalFrames) * 100,
			});
			if (i % 8 === 7) {
				await new Promise((r) => setTimeout(r, 0));
			}
		}

		await encoder.flush();
		encoder.close();

		if (streamMuxer && exportId) {
			streamMuxer.finalize();
			await writeChain;
			if (writeErr) throw writeErr;
			return await exportFinish(exportId);
		}
		memMuxer?.finalize();
		return writeBytesToTarget(
			new Uint8Array(memTarget?.buffer ?? new ArrayBuffer(0)),
			options.outputPath,
			options.skipBrowserDownload,
		);
	} catch (err) {
		try {
			if (encoder.state !== "closed") encoder.close();
		} catch {
			// ignore encoder close errors
		}
		if (exportId) {
			await writeChain.catch(() => {});
			await exportAbort(exportId).catch(() => {});
		}
		throw err;
	}
}
