import { useCallback, useEffect, useRef, useState } from "react";
import type { StringKey } from "../i18n/strings";
import {
	listenAnnotationCommand,
	listenAnnotationVisibility,
	setAnnotationClickThrough,
	setCaptureExcluded,
} from "../lib/tauriBridge";
import type { AnnotationToolId } from "../types";

interface Point {
	x: number;
	y: number;
}

type DrawItem =
	| { kind: "pen" | "highlighter"; color: string; width: number; points: Point[] }
	| { kind: "arrow"; color: string; width: number; x1: number; y1: number; x2: number; y2: number }
	| { kind: "rect"; color: string; width: number; x1: number; y1: number; x2: number; y2: number }
	| { kind: "step"; color: string; x: number; y: number; num: number }
	| { kind: "note"; color: string; x: number; y: number; text: string };

interface LaserPoint {
	x: number;
	y: number;
	bornAt: number;
}

interface AnnotationOverlayWindowProps {
	t: (k: StringKey) => string;
}

function drawArrowStroke(
	ctx: CanvasRenderingContext2D,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	color: string,
	width: number,
) {
	const angle = Math.atan2(y2 - y1, x2 - x1);
	const headLen = Math.max(14, width * 3.8);
	ctx.save();
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = width;
	ctx.lineCap = "round";
	ctx.shadowColor = "rgba(0,0,0,0.45)";
	ctx.shadowBlur = 6;
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2 - Math.cos(angle) * (headLen * 0.65), y2 - Math.sin(angle) * (headLen * 0.65));
	ctx.stroke();

	ctx.beginPath();
	ctx.moveTo(x2, y2);
	ctx.lineTo(
		x2 - headLen * Math.cos(angle - Math.PI / 6),
		y2 - headLen * Math.sin(angle - Math.PI / 6),
	);
	ctx.lineTo(
		x2 - headLen * Math.cos(angle + Math.PI / 6),
		y2 - headLen * Math.sin(angle + Math.PI / 6),
	);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}

function drawItem(ctx: CanvasRenderingContext2D, item: DrawItem) {
	ctx.save();
	if (item.kind === "pen" || item.kind === "highlighter") {
		if (item.points.length < 2) {
			ctx.restore();
			return;
		}
		ctx.strokeStyle = item.color;
		ctx.lineWidth = item.kind === "highlighter" ? 26 : item.width;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.globalAlpha = item.kind === "highlighter" ? 0.36 : 0.96;
		if (item.kind === "pen") {
			ctx.shadowColor = "rgba(0,0,0,0.38)";
			ctx.shadowBlur = 4;
		}
		ctx.beginPath();
		ctx.moveTo(item.points[0].x, item.points[0].y);
		for (let i = 1; i < item.points.length - 1; i++) {
			const mx = (item.points[i].x + item.points[i + 1].x) * 0.5;
			const my = (item.points[i].y + item.points[i + 1].y) * 0.5;
			ctx.quadraticCurveTo(item.points[i].x, item.points[i].y, mx, my);
		}
		const last = item.points[item.points.length - 1];
		ctx.lineTo(last.x, last.y);
		ctx.stroke();
	} else if (item.kind === "arrow") {
		drawArrowStroke(ctx, item.x1, item.y1, item.x2, item.y2, item.color, item.width);
	} else if (item.kind === "rect") {
		const rx = Math.min(item.x1, item.x2);
		const ry = Math.min(item.y1, item.y2);
		const rw = Math.abs(item.x2 - item.x1);
		const rh = Math.abs(item.y2 - item.y1);
		ctx.strokeStyle = item.color;
		ctx.lineWidth = item.width;
		ctx.shadowColor = "rgba(0,0,0,0.4)";
		ctx.shadowBlur = 6;
		ctx.beginPath();
		ctx.roundRect(rx, ry, rw, rh, 10);
		ctx.stroke();
		ctx.globalAlpha = 0.12;
		ctx.fillStyle = item.color;
		ctx.fill();
	} else if (item.kind === "step") {
		ctx.shadowColor = "rgba(0,0,0,0.45)";
		ctx.shadowBlur = 8;
		ctx.fillStyle = item.color;
		ctx.beginPath();
		ctx.arc(item.x, item.y, 17, 0, Math.PI * 2);
		ctx.fill();
		ctx.shadowColor = "transparent";
		ctx.lineWidth = 2.5;
		ctx.strokeStyle = "#ffffff";
		ctx.stroke();
		ctx.fillStyle =
			item.color === "#ffffff" ||
			item.color === "#e3eff3" ||
			item.color === "#8ad8e6" ||
			item.color === "#4dc0d4"
				? "#07161b"
				: "#ffffff";
		ctx.font = "800 16px 'Segoe UI', system-ui, sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(String(item.num), item.x, item.y + 1);
	} else if (item.kind === "note") {
		const lines = item.text.split("\n").filter((l) => l.trim().length > 0);
		if (lines.length === 0) {
			ctx.restore();
			return;
		}
		ctx.font = "600 15px 'Segoe UI', system-ui, sans-serif";
		const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), 120);
		const padX = 16;
		const padY = 12;
		const lineH = 22;
		const boxW = Math.min(360, maxLineW + padX * 2 + 6);
		const boxH = lines.length * lineH + padY * 2;
		ctx.shadowColor = "rgba(2, 8, 16, 0.55)";
		ctx.shadowBlur = 14;
		ctx.fillStyle = "rgba(9, 24, 36, 0.94)";
		ctx.beginPath();
		ctx.roundRect(item.x, item.y, boxW, boxH, 10);
		ctx.fill();
		ctx.shadowColor = "transparent";
		ctx.strokeStyle = item.color;
		ctx.lineWidth = 2;
		ctx.stroke();

		ctx.fillStyle = item.color;
		ctx.beginPath();
		ctx.roundRect(item.x, item.y, 5, boxH, [10, 0, 0, 10]);
		ctx.fill();

		ctx.fillStyle = "#eef8ff";
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		lines.forEach((line, idx) => {
			ctx.fillText(line, item.x + padX + 4, item.y + padY + idx * lineH + lineH / 2, boxW - 28);
		});
	}
	ctx.restore();
}

export function AnnotationOverlayWindow({ t }: AnnotationOverlayWindowProps) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const itemsRef = useRef<DrawItem[]>([]);
	const draftRef = useRef<DrawItem | null>(null);
	const laserRef = useRef<LaserPoint[]>([]);
	const drawingRef = useRef(false);
	const stepCounterRef = useRef(1);

	const [tool, setTool] = useState<AnnotationToolId>("pen");
	const [color, setColor] = useState("#4dc0d4");
	const [strokeWidth, setStrokeWidth] = useState(4.5);
	const [passthrough, setPassthrough] = useState(false);
	const [noteDraft, setNoteDraft] = useState<{ x: number; y: number; text: string } | null>(null);

	const toolRef = useRef(tool);
	const colorRef = useRef(color);
	const widthRef = useRef(strokeWidth);
	toolRef.current = tool;
	colorRef.current = color;
	widthRef.current = strokeWidth;

	const redraw = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const dpr = window.devicePixelRatio || 1;
		const w = window.innerWidth;
		const h = window.innerHeight;
		if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
		}
		ctx.save();
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, w, h);

		for (const item of itemsRef.current) {
			drawItem(ctx, item);
		}
		if (draftRef.current) {
			drawItem(ctx, draftRef.current);
		}

		const now = performance.now();
		const laser = laserRef.current.filter((p) => now - p.bornAt < 850);
		laserRef.current = laser;
		if (laser.length > 1) {
			for (let i = 1; i < laser.length; i++) {
				const age = (now - laser[i].bornAt) / 850;
				const alpha = Math.max(0, 1 - age);
				ctx.beginPath();
				ctx.moveTo(laser[i - 1].x, laser[i - 1].y);
				ctx.lineTo(laser[i].x, laser[i].y);
				ctx.strokeStyle = colorRef.current;
				ctx.globalAlpha = alpha * 0.85;
				ctx.lineWidth = Math.max(2, (1 - age) * 10);
				ctx.lineCap = "round";
				ctx.stroke();
			}
			const tip = laser[laser.length - 1];
			ctx.globalAlpha = 1;
			ctx.fillStyle = "#ffffff";
			ctx.beginPath();
			ctx.arc(tip.x, tip.y, 4.5, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}, []);

	useEffect(() => {
		document.documentElement.setAttribute("data-overlay", "true");
		void setCaptureExcluded(false);

		let raf = 0;
		const loop = () => {
			redraw();
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);

		let unlistenCmd: (() => void) | null = null;
		let unlistenVis: (() => void) | null = null;

		void listenAnnotationCommand((cmd) => {
			if (cmd.type === "tool" && cmd.tool) setTool(cmd.tool);
			else if (cmd.type === "color" && cmd.color) setColor(cmd.color);
			else if (cmd.type === "width" && cmd.width) setStrokeWidth(cmd.width);
			else if (cmd.type === "undo") {
				const popped = itemsRef.current.pop();
				if (popped?.kind === "step") {
					stepCounterRef.current = Math.max(1, stepCounterRef.current - 1);
				}
			} else if (cmd.type === "clear") {
				itemsRef.current = [];
				draftRef.current = null;
				laserRef.current = [];
				stepCounterRef.current = 1;
				setNoteDraft(null);
			}
		}).then((fn) => {
			unlistenCmd = fn;
		});

		void listenAnnotationVisibility((vis) => {
			setPassthrough(vis.passthrough);
			if (vis.passthrough) {
				setNoteDraft(null);
			}
		}).then((fn) => {
			unlistenVis = fn;
		});

		const onKey = (e: KeyboardEvent) => {
			if (document.activeElement?.tagName === "TEXTAREA") return;
			if (e.key === "Escape") {
				void setAnnotationClickThrough(true);
			} else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
				e.preventDefault();
				itemsRef.current.pop();
			} else if (e.key === "Delete" || e.key.toLowerCase() === "c") {
				itemsRef.current = [];
				stepCounterRef.current = 1;
			} else if (e.key === "1") setTool("pen");
			else if (e.key === "2") setTool("highlighter");
			else if (e.key === "3") setTool("arrow");
			else if (e.key === "4") setTool("rect");
			else if (e.key === "5") setTool("step");
			else if (e.key === "6") setTool("note");
			else if (e.key === "7") setTool("laser");
		};
		window.addEventListener("keydown", onKey);

		return () => {
			document.documentElement.removeAttribute("data-overlay");
			cancelAnimationFrame(raf);
			window.removeEventListener("keydown", onKey);
			unlistenCmd?.();
			unlistenVis?.();
		};
	}, [redraw]);

	const commitNote = () => {
		if (!noteDraft) return;
		if (noteDraft.text.trim()) {
			itemsRef.current.push({
				kind: "note",
				color: colorRef.current,
				x: noteDraft.x,
				y: noteDraft.y,
				text: noteDraft.text.trim(),
			});
		}
		setNoteDraft(null);
	};

	const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (passthrough || e.button !== 0) return;
		const x = e.clientX;
		const y = e.clientY;
		const active = toolRef.current;

		if (active === "note") {
			commitNote();
			setNoteDraft({ x, y, text: "" });
			return;
		}
		if (active === "step") {
			itemsRef.current.push({
				kind: "step",
				color: colorRef.current,
				x,
				y,
				num: stepCounterRef.current++,
			});
			return;
		}

		drawingRef.current = true;
		e.currentTarget.setPointerCapture(e.pointerId);
		if (active === "laser") {
			laserRef.current.push({ x, y, bornAt: performance.now() });
		} else if (active === "pen" || active === "highlighter") {
			draftRef.current = {
				kind: active,
				color: colorRef.current,
				width: widthRef.current,
				points: [{ x, y }],
			};
		} else if (active === "arrow" || active === "rect") {
			draftRef.current = {
				kind: active,
				color: colorRef.current,
				width: widthRef.current,
				x1: x,
				y1: y,
				x2: x,
				y2: y,
			};
		}
	};

	const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (!drawingRef.current) return;
		const x = e.clientX;
		const y = e.clientY;
		if (toolRef.current === "laser") {
			laserRef.current.push({ x, y, bornAt: performance.now() });
			return;
		}
		const draft = draftRef.current;
		if (!draft) return;
		if (draft.kind === "pen" || draft.kind === "highlighter") {
			draft.points.push({ x, y });
		} else if (draft.kind === "arrow" || draft.kind === "rect") {
			draft.x2 = x;
			draft.y2 = y;
		}
	};

	const onPointerUp = () => {
		if (!drawingRef.current) return;
		drawingRef.current = false;
		if (draftRef.current) {
			itemsRef.current.push(draftRef.current);
			draftRef.current = null;
		}
	};

	return (
		<div
			className="annotation-root"
			style={{
				pointerEvents: passthrough ? "none" : "auto",
				cursor: passthrough ? "default" : tool === "note" ? "text" : "crosshair",
			}}
		>
			<canvas
				ref={canvasRef}
				className="annotation-canvas"
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
			/>
			{noteDraft && !passthrough ? (
				<div
					className="annotation-note-input-wrap"
					style={{
						left: Math.min(window.innerWidth - 280, Math.max(12, noteDraft.x)),
						top: Math.min(window.innerHeight - 120, Math.max(12, noteDraft.y)),
						borderColor: color,
					}}
				>
					<textarea
						rows={2}
						className="annotation-note-textarea"
						placeholder={t("notePlaceholder")}
						value={noteDraft.text}
						onChange={(e) => setNoteDraft({ ...noteDraft, text: e.target.value })}
						onKeyDown={(e) => {
							if (e.key === "Escape") {
								setNoteDraft(null);
							} else if (e.key === "Enter" && !e.shiftKey) {
								e.preventDefault();
								commitNote();
							}
						}}
						onBlur={commitNote}
					/>
				</div>
			) : null}
		</div>
	);
}
