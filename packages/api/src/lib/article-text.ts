/**
 * What the feed says about an article, read from its Markdown: the first
 * words without any styling, and how long it takes to read.
 */

const WORDS_PER_MINUTE = 220;
const EXCERPT_LENGTH = 280;

const FENCE = /^\s*```/;
const HEADING = /^#{1,6}\s+/;
const BLOCK_MARK = /^\s*(?:>\s?|[-*]\s+|\d{1,9}[.)]\s+)/;
// Bounded, so a text made of open brackets cannot take long to read.
const IMAGE = /!\[[^\]\n]{0,500}\]\([^)\s]{0,2048}\)/g;
const LINK = /\[([^\]\n]{0,500})\]\([^)\s]{0,2048}\)/g;
const STYLE = /\*\*|~~|`|(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu;
const ESCAPE = /\\([\\*_~[\]>\-.)#`!])/g;
const SPACES = /\s+/g;
const CUT_WORD = /\s+\S*$/;

/** The words of the article, line by line. Code blocks and images are out. */
function plainLines(markdown: string): { heading: boolean; text: string }[] {
	const lines: { heading: boolean; text: string }[] = [];
	let inCode = false;
	for (const line of markdown.split("\n")) {
		if (FENCE.test(line)) {
			inCode = !inCode;
			continue;
		}
		if (inCode) {
			continue;
		}
		const text = line
			.replace(HEADING, "")
			.replace(BLOCK_MARK, "")
			.replace(IMAGE, "")
			.replace(LINK, "$1")
			.replace(STYLE, "")
			.replace(ESCAPE, "$1")
			.replace(SPACES, " ")
			.trim();
		if (text) {
			lines.push({ heading: HEADING.test(line), text });
		}
	}
	return lines;
}

/** The first words of the text, cut at a word. Headings only when alone. */
export function articleExcerpt(markdown: string): string {
	const lines = plainLines(markdown);
	const body = lines.filter((line) => !line.heading);
	const text = (body.length > 0 ? body : lines)
		.map((line) => line.text)
		.join(" ");
	if (text.length <= EXCERPT_LENGTH) {
		return text;
	}
	const cut = text.slice(0, EXCERPT_LENGTH);
	return `${cut.replace(CUT_WORD, "")}…`;
}

/** Whole minutes to read the text, at least one. */
export function readingMinutes(markdown: string): number {
	const words = markdown.split(SPACES).filter(Boolean).length;
	return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}
