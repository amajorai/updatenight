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

/** The site icon of a news source, by the host of the story's address. */
export function sourceIconUrl(url: string, size = 64): string | undefined {
	try {
		return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=${size}`;
	} catch {
		return;
	}
}

/** A story's own page on Update Night, with its replies. */
export function newsItemPath(id: string): string {
	return `/news/${encodeURIComponent(id)}`;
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
