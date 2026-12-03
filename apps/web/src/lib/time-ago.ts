const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

function toDate(value: string | Date): Date | null {
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * How long ago a moment was, as a feed says it: "just now", "5m ago",
 * "3h ago", "2d ago", "3w ago", "4mo ago", "2y ago". A moment ahead of
 * `now` (a clock that runs a little off) reads "just now". Null for a bad
 * date.
 */
export function timeAgo(value: string | Date, now: number): string | null {
	const date = toDate(value);
	if (!date) {
		return null;
	}
	const passed = now - date.getTime();
	if (passed < MINUTE) {
		return "just now";
	}
	if (passed < HOUR) {
		return `${Math.floor(passed / MINUTE)}m ago`;
	}
	if (passed < DAY) {
		return `${Math.floor(passed / HOUR)}h ago`;
	}
	if (passed < WEEK) {
		return `${Math.floor(passed / DAY)}d ago`;
	}
	if (passed < MONTH) {
		return `${Math.floor(passed / WEEK)}w ago`;
	}
	if (passed < YEAR) {
		return `${Math.floor(passed / MONTH)}mo ago`;
	}
	return `${Math.floor(passed / YEAR)}y ago`;
}

const EXACT_OPTIONS: Intl.DateTimeFormatOptions = {
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
	month: "short",
	weekday: "short",
	year: "numeric",
};

const EXACT = new Intl.DateTimeFormat("en-SG", EXACT_OPTIONS);

/**
 * The full date and time of a moment, "Thu, 3 Dec 2026, 11:42 pm". Without
 * `timeZone` it is in the time zone of the machine that runs it, so only the
 * browser should call it that way. Null for a bad date.
 */
export function exactTime(
	value: string | Date,
	timeZone?: string
): string | null {
	const date = toDate(value);
	if (!date) {
		return null;
	}
	const format = timeZone
		? new Intl.DateTimeFormat("en-SG", { ...EXACT_OPTIONS, timeZone })
		: EXACT;
	return format.format(date);
}
