const HOUR_MS = 60 * 60 * 1000;

/** How long ago, in a few letters: "just now", "3h ago", "2d ago". */
export function timeAgo(when: string | number, now = Date.now()): string {
	const hours = Math.floor((now - new Date(when).getTime()) / HOUR_MS);
	if (Number.isNaN(hours)) return "";
	if (hours < 1) return "just now";
	if (hours < 24) return `${hours}h ago`;
	return `${Math.floor(hours / 24)}d ago`;
}
