import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { StudioProject } from "../types";
import { evaluateSpeedAt, renderStudioFrame, resolveOutputDimensions } from "./compositor";
import { GifLoopEncoder } from "./gifEncoder";
import {
	exportAbort,
	exportBegin,
	exportChunk,
	exportFinish,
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

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const target = Math.max(0, Math.min(video.duration || timeSec, timeSec));
		if (Math.abs(video.currentTime - target) < 0.004 && video.readyState >= 2) {
			resolve();
			return;
		}
		const onSeeked = () => {
			cleanup();
			resolve();
		};
		const onError = () => {
			cleanup();
			reject(new Error("Failed to seek source video frame."));
		};
		const cleanup = () => {
			video.removeEventListener("seeked", onSeeked);
			video.removeEventListener("error", onError);
		};
		video.addEventListener("seeked", onSeeked, { once: true });
		video.addEventListener("error", onError, { once: true });
		video.currentTime = target;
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
		video.addEventListener("loadeddata", () => resolve(), { once: true });
		video.addEventListener("error", () => reject(new Error("Could not decode source video.")), {
			once: true,
		});
	});
	return video;
}

export function buildExportTimelineSamples(project: StudioProject, fps: number): number[] {
	const startMs = Math.max(0, project.trimStartMs);
	const endMs = Math.max(startMs + 200, project.trimEndMs || project.durationMs);
	const stepMs = 1000 / Math.max(5, fps);
	const timestamps: number[] = [];
	let cursorMs = startMs;
	while (cursorMs < endMs && timestamps.length < 36000) {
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
	const srcUrl = mediaFileUrl(project.videoPath);
	const video = await loadVideoElement(srcUrl);
	const srcW = video.videoWidth || project.width || 1920;
	const srcH = video.videoHeight || project.height || 1080;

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
			await seekVideo(video, timestamps[i] / 1000);
			renderStudioFrame(ctx, video, srcW, srcH, project, timestamps[i], dims.width, dims.height);
			const img = ctx.getImageData(0, 0, dims.width, dims.height);
			gif.addFrame(img.data, delayMs);
			onProgress({
				currentFrame: i + 1,
				totalFrames,
				percent: ((i + 1) / totalFrames) * 100,
			});
		}
		const bytes = gif.finish();
		return writeBytesToTarget(bytes, options.outputPath, options.skipBrowserDownload);
	}

	if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
		throw new Error("WebCodecs VideoEncoder is not available in this WebView runtime.");
	}

	const target = new ArrayBufferTarget();
	const muxer = new Muxer({
		target,
		video: {
			codec: "avc",
			width: dims.width,
			height: dims.height,
		},
		fastStart: "in-memory",
	});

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
		output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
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

	const frameDurationUs = Math.round(1_000_000 / options.fps);
	for (let i = 0; i < totalFrames; i++) {
		if (signal?.aborted) {
			encoder.close();
			throw new Error("Export cancelled");
		}
		if (encoderError) throw encoderError;
		await seekVideo(video, timestamps[i] / 1000);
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
		onProgress({
			currentFrame: i + 1,
			totalFrames,
			percent: ((i + 1) / totalFrames) * 100,
		});
	}

	await encoder.flush();
	encoder.close();
	muxer.finalize();
	return writeBytesToTarget(
		new Uint8Array(target.buffer),
		options.outputPath,
		options.skipBrowserDownload,
	);
}
