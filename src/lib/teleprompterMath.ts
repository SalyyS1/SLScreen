export const DEFAULT_SPEAKING_WPM = 130;

export const DEMO_SCRIPT_TEMPLATE_HTML =
	"<p><strong>1. Hook (0:00 - 0:08)</strong></p>" +
	"<p>Show the final outcome first and state what problem this solves in one clear sentence.</p>" +
	"<p><strong>2. Live Walkthrough (0:08 - 0:45)</strong></p>" +
	"<ul><li>Open the main workflow and click through the core feature.</li><li>Highlight the speed gain or final output clearly.</li></ul>" +
	"<p><strong>3. Wrap-up (0:45 - 0:60)</strong></p>" +
	"<p>Summarize the takeaway and point viewers to the release download link.</p>";

export function countWordsFromHtml(html: string): number {
	if (!html) return 0;
	const plain = html
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&[a-z#0-9]+;/gi, " ")
		.trim();
	if (!plain) return 0;
	return plain.split(/\s+/).filter(Boolean).length;
}

export function estimateSpeakingSeconds(
	wordCount: number,
	wpm: number = DEFAULT_SPEAKING_WPM,
): number {
	if (!Number.isFinite(wordCount) || wordCount <= 0) return 0;
	const safeWpm = Number.isFinite(wpm) && wpm > 0 ? wpm : DEFAULT_SPEAKING_WPM;
	return Math.max(1, Math.round((wordCount / safeWpm) * 60));
}

export function formatSpeakingEstimate(totalSeconds: number): string {
	const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.round(totalSeconds)) : 0;
	if (safe === 0) return "0s";
	if (safe < 60) return `~${safe}s`;
	const mins = Math.floor(safe / 60);
	const secs = safe % 60;
	return secs === 0 ? `~${mins}m` : `~${mins}m ${secs}s`;
}
