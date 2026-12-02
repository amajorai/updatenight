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

/** The site icon of a news source, by the host of the story's address. */
export function sourceIconUrl(url: string, size = 64): string | undefined {
	try {
		return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=${size}`;
	} catch {
		return;
	}
}

const WWW_RE = /^www\./;

/** The site a story is on, as people say it: "techcrunch.com". */
export function sourceHost(url: string): string | undefined {
	try {
		return new URL(url).hostname.replace(WWW_RE, "");
	} catch {
		return;
	}
}

/** Plural label of each news category, as the filter of the news page shows it. */
export const NEWS_CATEGORY_LABELS: Record<string, string> = {
	launch: "Launches",
	research: "Research",
	acquisition: "Acquisitions",
	update: "Updates",
	deprecation: "Deprecations",
	funding: "Funding",
	community: "Community",
	other: "Other",
};
