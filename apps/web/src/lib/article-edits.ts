/*
 * What the buttons of the article editor do to the text, as plain functions:
 * each takes the text with its selection and says which part to replace, with
 * what, and what is selected after.
 */

export interface Selected {
	end: number;
	start: number;
	text: string;
}

export interface TextEdit {
	/** The part from `from` to `to` becomes `insert`. */
	from: number;
	insert: string;
	/** The selection after it, in the new text. */
	selectEnd: number;
	selectStart: number;
	to: number;
}

/** The text after an edit. */
export function edited(text: string, edit: TextEdit): string {
	return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}

/**
 * Puts a mark on both sides of the selected words, or takes it off when it is
 * there. The mark hugs the words: spaces at the ends stay outside it.
 */
export function toggleMark(
	{ end, start, text }: Selected,
	mark: string,
	placeholder: string
): TextEdit {
	const picked = text.slice(start, end);
	const words = picked.trim();
	const from = start + (picked.length - picked.trimStart().length);
	const to = from + words.length;
	const size = mark.length;
	if (
		words &&
		text.slice(from - size, from) === mark &&
		text.slice(to, to + size) === mark
	) {
		return {
			from: from - size,
			insert: words,
			selectEnd: to - size,
			selectStart: from - size,
			to: to + size,
		};
	}
	if (!words) {
		return {
			from: start,
			insert: `${mark}${placeholder}${mark}`,
			selectEnd: start + size + placeholder.length,
			selectStart: start + size,
			to: start,
		};
	}
	return {
		from,
		insert: `${mark}${words}${mark}`,
		selectEnd: to + size,
		selectStart: from + size,
		to,
	};
}

export type LineStyle = "bullets" | "heading" | "numbers" | "quote" | "small";

const LINE_MARK = /^(?:#{1,6}\s+|>\s?|[-*]\s+|\d{1,9}[.)]\s+)/;
const HAS_MARK: Record<LineStyle, RegExp> = {
	bullets: /^[-*]\s+/,
	heading: /^##\s+/,
	numbers: /^\d{1,9}[.)]\s+/,
	quote: /^>\s?/,
	small: /^###\s+/,
};

function markOf(style: LineStyle, index: number): string {
	switch (style) {
		case "bullets":
			return "- ";
		case "heading":
			return "## ";
		case "numbers":
			return `${index + 1}. `;
		case "quote":
			return "> ";
		default:
			return "### ";
	}
}

/**
 * Makes the selected lines a heading, a quote or a list, or plain again when
 * they all are one already.
 */
export function toggleLines(
	{ end, start, text }: Selected,
	style: LineStyle
): TextEdit {
	const from = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
	const next = text.indexOf("\n", end);
	const to = next === -1 ? text.length : next;
	const lines = text.slice(from, to).split("\n");
	const written = lines.filter((line) => line.trim());
	const off =
		written.length > 0 && written.every((line) => HAS_MARK[style].test(line));
	let count = 0;
	const insert = lines
		.map((line) => {
			if (!line.trim() && lines.length > 1) {
				return line;
			}
			const words = line.replace(LINE_MARK, "");
			if (off) {
				return words;
			}
			const mark = markOf(style, count);
			count += 1;
			return mark + words;
		})
		.join("\n");
	const after = from + insert.length;
	// With only a cursor it stays at the same words; else the lines stay picked.
	const cursor = Math.max(from, after - (to - end));
	return {
		from,
		insert,
		selectEnd: start === end ? cursor : after,
		selectStart: start === end ? cursor : from,
		to,
	};
}

const ENDS_LINE = /\n$/;
const ENDS_BLOCK = /\n\n$/;
const STARTS_LINE = /^\n/;
const STARTS_BLOCK = /^\n\n/;

function gapBefore(text: string): string {
	if (!text || ENDS_BLOCK.test(text)) {
		return "";
	}
	return ENDS_LINE.test(text) ? "\n" : "\n\n";
}

function gapAfter(text: string): string {
	if (STARTS_BLOCK.test(text)) {
		return "";
	}
	return STARTS_LINE.test(text) ? "\n" : "\n\n";
}

/** Puts a block of its own in the text, with an empty line on both sides. */
function insertBlock(
	{ end, start, text }: Selected,
	block: string,
	cursor?: number
): TextEdit {
	const before = gapBefore(text.slice(0, start));
	const insert = `${before}${block}${gapAfter(text.slice(end))}`;
	const at =
		cursor === undefined
			? start + insert.length
			: start + before.length + cursor;
	return { from: start, insert, selectEnd: at, selectStart: at, to: end };
}

const FENCE = "```";

/** Makes the selected text a code block, or starts an empty one. */
export function insertCode(selected: Selected): TextEdit {
	const code = selected.text.slice(selected.start, selected.end);
	const open = `${FENCE}\n${code}`;
	return insertBlock(selected, `${open}\n${FENCE}`, open.length);
}

const LABEL_BREAKS = /\s*[[\]\n]+\s*/g;

/** Words that can stand between the square brackets of a link. */
function labelOf(value: string): string {
	return value.replace(LABEL_BREAKS, " ").trim();
}

export function insertImage(
	selected: Selected,
	image: { alt: string; src: string }
): TextEdit {
	return insertBlock(selected, `![${labelOf(image.alt)}](${image.src})`);
}

/** Puts an emoji at the cursor, in place of the selected words. */
export function insertEmoji({ end, start }: Selected, emoji: string): TextEdit {
	const at = start + emoji.length;
	return {
		from: start,
		insert: emoji,
		selectEnd: at,
		selectStart: at,
		to: end,
	};
}

/** Puts a link in place of the selected words. */
export function insertLink(
	{ end, start }: Selected,
	link: { href: string; label: string }
): TextEdit {
	const insert = `[${labelOf(link.label) || link.href}](${link.href})`;
	const at = start + insert.length;
	return { from: start, insert, selectEnd: at, selectStart: at, to: end };
}

const SCHEME = /^[a-z][a-z\d+.-]*:/i;
const WEB = /^https?:$/;

/**
 * A web address as the text keeps it: https is added when it is left out, and
 * brackets are written so they cannot end the link early. Null when it is not
 * a web address.
 */
export function webAddress(value: string): string | null {
	const typed = value.trim();
	if (!typed) {
		return null;
	}
	try {
		const url = new URL(SCHEME.test(typed) ? typed : `https://${typed}`);
		if (!(WEB.test(url.protocol) && url.hostname.includes("."))) {
			return null;
		}
		return url.href.replaceAll("(", "%28").replaceAll(")", "%29");
	} catch {
		return null;
	}
}
