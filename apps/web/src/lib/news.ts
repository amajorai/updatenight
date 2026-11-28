/** Adds `ref=updatenight` to an outbound news link; returns bad URLs as they are. */
export function withRef(url: string): string {
	try {
		const parsed = new URL(url);
		parsed.searchParams.set("ref", "updatenight");
		return parsed.toString();
	} catch {
		return url;
	}
}

const SHORT_DATE = new Intl.DateTimeFormat("en-SG", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});

const LONG_DATE = new Intl.DateTimeFormat("en-SG", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
	year: "numeric",
});

/**
 * Short date for a news item, in UTC so server and browser render the same
 * text. The year shows only when it differs from `now`'s year.
 */
export function formatNewsDate(
	value: string | Date,
	now: Date = new Date()
): string | null {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return null;
	}
	const format =
		date.getUTCFullYear() === now.getUTCFullYear() ? SHORT_DATE : LONG_DATE;
	return format.format(date);
}
