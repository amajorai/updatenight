import { BADGE_SIZES, type BadgeSize } from "../../components/share/badge-svg";
import { escapeHtml } from "./embed";

const MARKDOWN_SPECIAL = /([\\[\]()*_`!<>])/g;
const LINE_BREAKS = /[\r\n]+/g;
const MARKDOWN_URL_SPECIAL = /[()<>\s]/g;

/** Text for the alt of a Markdown image: one line, Markdown characters escaped. */
export function escapeMarkdownText(value: string): string {
	return value.replace(LINE_BREAKS, " ").replace(MARKDOWN_SPECIAL, "\\$1");
}

/** An address for a Markdown link: brackets, angle brackets and spaces percent encoded. */
export function escapeMarkdownUrl(value: string): string {
	return value.replace(
		MARKDOWN_URL_SPECIAL,
		(c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`
	);
}

/**
 * The copy-paste snippets for a badge, the same text as the badge panel
 * shows. `pageUrl` must already carry `?ref=badge-<slug>&utm_source=badge`.
 * The name and both addresses are escaped for HTML and for Markdown.
 */
export function buildBadgeSnippets({
	name,
	pageUrl,
	badgeUrl,
	size,
}: {
	badgeUrl: string;
	name: string;
	pageUrl: string;
	size: BadgeSize;
}) {
	const { width, height } = BADGE_SIZES[size];
	const alt = `${name.replace(LINE_BREAKS, " ")} on Update Night`;
	return {
		html: `<a href="${escapeHtml(pageUrl)}" target="_blank" rel="noopener"><img src="${escapeHtml(badgeUrl)}" alt="${escapeHtml(alt)}" width="${width}" height="${height}" /></a>`,
		markdown: `[![${escapeMarkdownText(alt)}](${escapeMarkdownUrl(badgeUrl)})](${escapeMarkdownUrl(pageUrl)})`,
	};
}
