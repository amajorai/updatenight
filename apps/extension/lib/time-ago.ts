const HOUR_MS = 60 * 60 * 1000;
const MONTH_DAYS = 30;
const YEAR_DAYS = 365;

/** How long ago, in a few letters: "just now", "3h ago", "2d ago", "4mo ago", "2y ago". */
export function timeAgo(when: string | number, now = Date.now()): string {
	const hours = Math.floor((now - new Date(when).getTime()) / HOUR_MS);
	if (Number.isNaN(hours)) return "";
	if (hours < 1) return "just now";
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	if (days < MONTH_DAYS) return `${days}d ago`;
	if (days < YEAR_DAYS) return `${Math.floor(days / MONTH_DAYS)}mo ago`;
	return `${Math.floor(days / YEAR_DAYS)}y ago`;
}
