/**
 * Text of the feeds is written by strangers. It is stored as plain text: no
 * markup, no control or direction characters, and never longer than its place
 * needs.
 */
const CONTROL = /\p{Cc}/gu;
const INVISIBLE = /\p{Cf}/gu;
const SPACES = /\s+/g;
const HALF_CHARACTER = /[\uD800-\uDBFF]$/;
const CODE_BLOCK = /```[\s\S]*?(?:```|$)/g;
const HEADING_LINE = /^[ \t]{0,3}#{1,6}[ \t].*$/gm;
const LINE_MARK = /^[ \t]{0,3}(?:>|[-*+]|\d{1,3}[.)])[ \t]+/gm;
const HTML_TAG = /<[/!]?[a-z][^<>]{0,300}>/gi;
const LINK = /!?\[([^[\]]{0,300})\]\([^()\s]{0,500}\)/g;
// Underscores stay: "__proto__" is a name here far more often than a mark.
const EMPHASIS = /\*\*|`+/g;

/** The most of a description that is read for its summary. */
const MARKDOWN_READ = 4000;

/** One line of plain text, cut at `max` characters. */
export function plainLine(value: string, max: number): string {
	const text = value
		.slice(0, max * 4)
		.replace(CONTROL, " ")
		.replace(INVISIBLE, "")
		.replace(SPACES, " ")
		.trim();
	if (text.length <= max) {
		return text.replace(HALF_CHARACTER, "");
	}
	const cut = text.slice(0, max - 1).replace(HALF_CHARACTER, "");
	return `${cut.trimEnd()}…`;
}

/** The start of a Markdown text as one line without its marks and headings. */
export function markdownSummary(value: string, max: number): string {
	const text = value
		.slice(0, MARKDOWN_READ)
		.replaceAll("\r\n", "\n")
		.replace(CODE_BLOCK, " ")
		.replace(HEADING_LINE, " ")
		.replace(HTML_TAG, " ")
		.replace(LINK, "$1")
		.replace(LINE_MARK, "")
		.replace(EMPHASIS, "");
	return plainLine(text, max);
}

/** An http(s) address without a login in it, or null. */
export function webAddress(value: string, max: number): string | null {
	const address = value.trim();
	if (address.length > max || !URL.canParse(address)) {
		return null;
	}
	const url = new URL(address);
	if (!(url.protocol === "https:" || url.protocol === "http:")) {
		return null;
	}
	return url.username || url.password ? null : url.toString();
}
