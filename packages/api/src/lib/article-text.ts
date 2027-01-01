/**
 * What the feed says about an article, read from its Markdown: the first
 * words without any styling, and how long it takes to read.
 */

const WORDS_PER_MINUTE = 220;
/** Chinese and Japanese put no space between words, so letters count. */
const LETTERS_PER_MINUTE = 500;
const EXCERPT_LENGTH = 280;

const FENCE = /^\s*```/;
const HEADING = /^#{1,6}\s+/;
const BLOCK_MARK = /^\s*(?:>\s?|[-*]\s+|\d{1,9}[.)]\s+)/;
// Bounded, so a text made of open brackets cannot take long to read.
const IMAGE = /!\[[^\]\n]{0,500}\]\([^)\s]{0,2048}\)/g;
const LINK = /\[([^\]\n]{0,500})\]\([^)\s]{0,2048}\)/g;
// A mark with a space on both sides is no styling: "5 * 3".
const STYLE =
	/\*\*|~~|`|(?!(?<=\s)[*_]\s)(?:(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}]))/gu;
const ESCAPE = /\\([\\*_~[\]>\-.)#`!])/g;
// Such a mark waits in a private code point while the styling is taken out.
const PRIVATE = /\p{Co}/gu;
const PRIVATE_FROM = 0xe0_00;
const ASCII = 0x80;
const SPACES = /\s+/g;
const HALF_EMOJI = /\p{Cs}$/u;
const SPACELESS_LETTER =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const LETTER = /[\p{L}\p{N}]/u;

function holdMark(_: string, mark: string): string {
	return String.fromCharCode(PRIVATE_FROM + mark.charCodeAt(0));
}

function releaseMark(held: string): string {
	const code = held.charCodeAt(0) - PRIVATE_FROM;
	return code >= 0 && code < ASCII ? String.fromCharCode(code) : held;
}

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
			.replace(ESCAPE, holdMark)
			.replace(IMAGE, "")
			.replace(LINK, "$1")
			.replace(STYLE, "")
			.replace(PRIVATE, releaseMark)
			.replace(SPACES, " ")
			.trim();
		if (text) {
			lines.push({ heading: HEADING.test(line), text });
		}
	}
	return lines;
}

/**
 * The first words of the text, cut at a word where the text has spaces.
 * Headings only when alone.
 */
export function articleExcerpt(markdown: string): string {
	const lines = plainLines(markdown);
	const body = lines.filter((line) => !line.heading);
	const text = (body.length > 0 ? body : lines)
		.map((line) => line.text)
		.join(" ");
	if (text.length <= EXCERPT_LENGTH) {
		return text;
	}
	const cut = text.slice(0, EXCERPT_LENGTH).replace(HALF_EMOJI, "");
	const space = cut.lastIndexOf(" ");
	return `${space > EXCERPT_LENGTH / 2 ? cut.slice(0, space) : cut}…`;
}

/** Whole minutes to read the text, at least one. */
export function readingMinutes(markdown: string): number {
	const letters = markdown.match(SPACELESS_LETTER)?.length ?? 0;
	const words = markdown
		.replace(SPACELESS_LETTER, " ")
		.split(SPACES)
		.filter((word) => LETTER.test(word)).length;
	return Math.max(
		1,
		Math.round(words / WORDS_PER_MINUTE + letters / LETTERS_PER_MINUTE)
	);
}
