import type { Entry, EntryList, NewsItem, NewsList } from "./api.ts";

const JSON_INDENT = 2;

const displayValue = (value: string | null | undefined): string =>
	value && value.length > 0 ? value : "—";

export const formatSearchOutput = (
	query: string,
	result: EntryList,
	asJson: boolean,
): string => {
	if (asJson) {
		return JSON.stringify({ query, ...result }, null, JSON_INDENT);
	}
	if (result.items.length === 0) {
		return `No entries found for: ${query}`;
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
	for (const entry of result.items) {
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

export const formatEntryOutput = (entry: Entry, asJson: boolean): string => {
	if (asJson) {
		return JSON.stringify(entry, null, JSON_INDENT);
	}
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
		return JSON.stringify(result, null, JSON_INDENT);
	}
	if (result.items.length === 0) {
		return "No news items found.";
	}
	return result.items.map((item) => formatNewsItem(item)).join("\n\n");
};

const formatNewsItem = (item: NewsItem): string => {
	const date = item.postedAt.slice(0, 10);
	return [
		item.title,
		`  ${date}  ·  ${item.sourceName}`,
		`  ${item.topics.join(", ") || "No topics"}`,
		`  ${item.sourceUrl}`,
		`  ${item.summary}`,
	].join("\n");
};
