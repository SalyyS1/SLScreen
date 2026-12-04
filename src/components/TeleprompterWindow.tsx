import { EyeOff, FlipHorizontal2, Minus, Pause, Play, Plus, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { StringKey } from "../i18n/strings";
import {
	loadTeleprompterState,
	saveTeleprompterState,
	setCaptureExcluded,
} from "../lib/tauriBridge";
import {
	countWordsFromHtml,
	DEMO_SCRIPT_TEMPLATE_HTML,
	estimateSpeakingSeconds,
	formatSpeakingEstimate,
} from "../lib/teleprompterMath";
import type { TeleprompterState } from "../types";

interface TeleprompterWindowProps {
	t: (k: StringKey) => string;
}

export function TeleprompterWindow({ t }: TeleprompterWindowProps) {
	const [state, setState] = useState<TeleprompterState>({
		notesHtml: "",
		speed: 40,
		fontSize: 18,
		mirrored: false,
	});
	const [playing, setPlaying] = useState(false);
	const editorRef = useRef<HTMLDivElement | null>(null);
	const loadedRef = useRef(false);

	useEffect(() => {
		void setCaptureExcluded(true);
		void loadTeleprompterState().then((loaded) => {
			loadedRef.current = true;
			setState(loaded);
			if (editorRef.current) {
				editorRef.current.innerHTML = loaded.notesHtml;
			}
		});
	}, []);

	useEffect(() => {
		if (!loadedRef.current) return;
		const timer = setTimeout(() => {
			void saveTeleprompterState(state);
		}, 250);
		return () => clearTimeout(timer);
	}, [state]);

	useEffect(() => {
		if (!playing) return;
		let raf = 0;
		let last = performance.now();
		let acc = editorRef.current?.scrollTop ?? 0;
		const tick = (now: number) => {
			const el = editorRef.current;
			if (!el) return;
			const dt = Math.min(100, now - last);
			last = now;
			const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
			acc = Math.min(maxScroll, acc + (state.speed * dt) / 1000);
			el.scrollTop = acc;
			if (maxScroll > 0 && acc >= maxScroll - 1) {
				setPlaying(false);
				return;
			}
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	}, [playing, state.speed]);

	const wordCount = useMemo(() => countWordsFromHtml(state.notesHtml), [state.notesHtml]);
	const durationLabel = useMemo(
		() => formatSpeakingEstimate(estimateSpeakingSeconds(wordCount)),
		[wordCount],
	);

	const insertOutline = () => {
		if (editorRef.current) {
			editorRef.current.innerHTML = DEMO_SCRIPT_TEMPLATE_HTML;
		}
		setState((prev) => ({ ...prev, notesHtml: DEMO_SCRIPT_TEMPLATE_HTML }));
	};

	return (
		<div className="teleprompter-shell">
			<div className="topbar" style={{ height: 48, padding: "0 12px" }}>
				<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
					<button
						type="button"
						className={`btn btn-sm${playing ? " btn-primary" : ""}`}
						onClick={() => setPlaying((p) => !p)}
					>
						{playing ? <Pause size={13} /> : <Play size={13} />}
						{playing ? t("teleprompterPause") : t("teleprompterPlay")}
					</button>

					<button
						type="button"
						className="btn btn-sm"
						onClick={() => setState((s) => ({ ...s, speed: Math.max(10, s.speed - 10) }))}
						title={t("teleprompterSpeed")}
					>
						<Minus size={12} />
					</button>
					<span style={{ fontSize: 11, fontFamily: "var(--font-mono)" }}>{state.speed}px/s</span>
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => setState((s) => ({ ...s, speed: Math.min(120, s.speed + 10) }))}
						title={t("teleprompterSpeed")}
					>
						<Plus size={12} />
					</button>

					<button
						type="button"
						className="btn btn-sm"
						onClick={() => setState((s) => ({ ...s, fontSize: Math.max(14, s.fontSize - 2) }))}
						title={t("teleprompterFont")}
					>
						A-
					</button>
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => setState((s) => ({ ...s, fontSize: Math.min(44, s.fontSize + 2) }))}
						title={t("teleprompterFont")}
					>
						A+
					</button>
					<button
						type="button"
						className={`btn btn-sm${state.mirrored ? " btn-primary" : ""}`}
						onClick={() => setState((s) => ({ ...s, mirrored: !s.mirrored }))}
						title={t("teleprompterMirror")}
					>
						<FlipHorizontal2 size={13} />
					</button>
				</div>

				<span
					className="badge-pill"
					style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
				>
					<EyeOff size={12} />
					{t("teleprompterHiddenBadge")}
				</span>
			</div>

			<div
				ref={editorRef}
				contentEditable={!playing && !state.mirrored}
				suppressContentEditableWarning
				className={`teleprompter-editor${state.mirrored ? " mirrored" : ""}`}
				style={{ fontSize: `${state.fontSize}px` }}
				data-placeholder={t("teleprompterPlaceholder")}
				onInput={(e) => {
					const html = e.currentTarget.innerHTML;
					setState((s) => ({ ...s, notesHtml: html }));
				}}
			/>

			<div
				style={{
					height: 40,
					padding: "0 14px",
					borderTop: "1px solid var(--border)",
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					fontSize: 12,
					color: "var(--muted)",
				}}
			>
				<span>
					{wordCount} {t("speakingWords")} - {durationLabel} {t("speakingRate")}
				</span>
				{wordCount === 0 && !playing ? (
					<button type="button" className="btn btn-sm" onClick={insertOutline}>
						<Sparkles size={13} />
						{t("teleprompterInsertOutline")}
					</button>
				) : null}
			</div>
		</div>
	);
}
