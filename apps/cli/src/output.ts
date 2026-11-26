import type { Entry, EntryList, NewsItem, NewsList } from "./api.ts";
import { terminalBlock, terminalJson, terminalText } from "./security.ts";

const displayValue = (value: string | null | undefined): string =>
	value && value.length > 0 ? value : "—";

const optionalText = (
	value: string | null | undefined,
): string | null | undefined =>
	typeof value === "string" ? terminalText(value) : value;

const optionalBlock = (
	value: string | null | undefined,
): string | null | undefined =>
	typeof value === "string" ? terminalBlock(value) : value;

/**
 * Returns a copy of a catalog entry whose text is safe to draw in a terminal.
 * Catalog text comes from the API, so it must not be able to send escape
 * sequences. The kind and slug are left as they are because they identify the
 * entry in later requests.
 */
export const toDisplayEntry = (entry: Entry): Entry => ({
	...entry,
	name: terminalText(entry.name),
	tagline: terminalText(entry.tagline),
	pricing: optionalText(entry.pricing),
	categories: entry.categories.map((category) => terminalText(category)),
	homepageUrl: terminalText(entry.homepageUrl),
	installSnippet: optionalBlock(entry.installSnippet),
	description: optionalBlock(entry.description),
	repoUrl: optionalText(entry.repoUrl),
	docsUrl: optionalText(entry.docsUrl),
	componentLibrarySlug: optionalText(entry.componentLibrarySlug),
	componentSlug: optionalText(entry.componentSlug),
});

/** Returns a copy of a news item whose text is safe to draw in a terminal. */
export const toDisplayNewsItem = (item: NewsItem): NewsItem => ({
	...item,
	title: terminalText(item.title),
	summary: terminalBlock(item.summary),
	sourceName: terminalText(item.sourceName),
	sourceUrl: terminalText(item.sourceUrl),
	topics: item.topics.map((topic) => terminalText(topic)),
	postedAt: terminalText(item.postedAt),
});

export const formatSearchOutput = (
	query: string,
	result: EntryList,
	asJson: boolean,
): string => {
	if (asJson) {
		return terminalJson({ query, ...result });
	}
	if (result.items.length === 0) {
		return `No entries found for: ${terminalText(query)}`;
	}

	const total = result.total ?? result.items.length;
	const limit = result.limit ?? result.items.length;
	const pages = result.pages ?? Math.ceil(total / limit);
	const range =
		result.offset === undefined
			? `page ${result.page ?? 1} of ${Math.max(1, pages)}`
			: `offset ${result.offset}`;
	const lines = [
		"Found " +
			total +
			" entries · " +
			range +
			" · showing " +
			result.items.length,
		"",
	];
	for (const item of result.items) {
		const entry = toDisplayEntry(item);
		lines.push(
			`${entry.name}  [${entry.kind}]  ${displayValue(entry.pricing)}`,
		);
		lines.push(`  ${entry.tagline}`);
		lines.push(
			"  " +
				(entry.categories.join(", ") || "Uncategorized") +
				"  ·  " +
				entry.homepageUrl,
		);
		lines.push("");
	}
	return lines.join("\n").trimEnd();
};

export const formatEntryOutput = (item: Entry, asJson: boolean): string => {
	if (asJson) {
		return terminalJson(item);
	}
	const entry = toDisplayEntry(item);
	const lines = [
		`${entry.name} [${entry.kind}]`,
		entry.tagline,
		"",
		`Pricing: ${displayValue(entry.pricing)}`,
		`Categories: ${entry.categories.join(", ") || "Uncategorized"}`,
		`Homepage: ${displayValue(entry.homepageUrl)}`,
	];
	if (entry.repoUrl) {
		lines.push(`Repository: ${entry.repoUrl}`);
	}
	if (entry.docsUrl) {
		lines.push(`Docs: ${entry.docsUrl}`);
	}
	if (entry.componentLibrarySlug) {
		lines.push(`Library: ${entry.componentLibrarySlug}`);
	}
	if (entry.componentSlug) {
		lines.push(`Component: ${entry.componentSlug}`);
	}
	if (entry.componentCount !== undefined) {
		lines.push(`Components: ${entry.componentCount}`);
	}
	if (entry.installSnippet) {
		lines.push("", "Install:", entry.installSnippet);
	}
	if (entry.description) {
		lines.push("", "Description:", entry.description);
	}
	return lines.join("\n");
};

export const formatNewsOutput = (result: NewsList, asJson: boolean): string => {
	if (asJson) {
		return terminalJson(result);
	}
	if (result.items.length === 0) {
		return "No news items found.";
	}
	return result.items.map((item) => formatNewsItem(item)).join("\n\n");
};

const formatNewsItem = (newsItem: NewsItem): string => {
	const item = toDisplayNewsItem(newsItem);
	const date = item.postedAt.slice(0, 10);
	return [
		item.title,
		`  ${date}  ·  ${item.sourceName}`,
		`  ${item.topics.join(", ") || "No topics"}`,
		`  ${item.sourceUrl}`,
		`  ${item.summary}`,
	].join("\n");
};
