// Text fitting. A slide gets raw strings of any length, so it measures them
// here to choose a font size and how many lines and points it can show.
// takumi clamps whatever is still too long, so a wrong guess never breaks
// the layout: it only ends a line with an ellipsis sooner.

const DASHES = /\s*[—―]\s*/g;
// Pictographs and their joiners. Geist has none, and takumi would fetch
// them from a CDN, so they are left out of every text.
const PICTOGRAPHS =
	/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]|\u{FE0F}|\u{200D}/gu;
const SPACES = /\s+/g;
const HOST_PREFIX = /^www\./;
const TRAILING_SLASH = /\/$/;

/** One line of clean text: single spaces, no pictographs, no em dashes. */
export function tidy(text: string | undefined): string {
	if (!text) {
		return "";
	}
	return text
		.replace(PICTOGRAPHS, "")
		.replace(DASHES, ", ")
		.replace(SPACES, " ")
		.trim();
}

/** The clean, non-empty items of a list, at most `max` of them. */
export function tidyList(items: string[] | undefined, max: number): string[] {
	return (items ?? [])
		.map(tidy)
		.filter((item) => item.length > 0)
		.slice(0, max);
}

/** "https://www.wacrm.tech/" as "wacrm.tech", a repository with its path. */
export function shortLink(url: string | undefined): string {
	if (!url) {
		return "";
	}
	try {
		const { hostname, pathname } = new URL(url);
		const host = hostname.replace(HOST_PREFIX, "");
		const path = pathname.replace(TRAILING_SLASH, "");
		return host === "github.com" ? `${host}${path}` : host;
	} catch {
		return "";
	}
}

// How wide Geist draws each character from space to "~", in thousandths of
// the font size at weight 500. Measured from takumi's own output.
const ADVANCES = [
	244, 229, 360, 515, 644, 810, 649, 185, 290, 290, 428, 563, 214, 419, 214,
	385, 683, 366, 630, 625, 629, 640, 604, 551, 624, 605, 303, 303, 545, 544,
	545, 570, 925, 689, 680, 713, 715, 601, 578, 713, 698, 263, 580, 638, 555,
	872, 728, 751, 638, 745, 680, 654, 578, 694, 678, 957, 633, 615, 561, 360,
	385, 360, 439, 559, 259, 564, 597, 553, 597, 566, 334, 597, 585, 238, 267,
	559, 271, 866, 574, 578, 597, 597, 358, 526, 349, 586, 560, 829, 565, 553,
	534, 395, 274, 395, 524,
];
const FIRST_CODE = 32;
const OTHER_ADVANCE = 600;
/** Chinese, Japanese and Korean characters are as wide as the font size. */
const WIDE_FROM = 0x2e_80;
const WIDE_ADVANCE = 1000;
const BASE_WEIGHT = 500;
/** Geist grows about 2.4 percent wider for each 100 of weight. */
const WIDTH_PER_WEIGHT = 0.000_24;

export interface Type {
	size: number;
	/** Letter spacing in em, such as -0.03. */
	tracking?: number;
	weight?: number;
}

/** The width of one line of text, in pixels. */
export function widthOf(text: string, type: Type): number {
	const scale =
		1 + ((type.weight ?? BASE_WEIGHT) - BASE_WEIGHT) * WIDTH_PER_WEIGHT;
	let units = 0;
	for (const char of text) {
		const code = char.codePointAt(0) ?? 0;
		const advance =
			code >= WIDE_FROM
				? WIDE_ADVANCE
				: (ADVANCES[code - FIRST_CODE] ?? OTHER_ADVANCE) * scale;
		units += advance + (type.tracking ?? 0) * 1000;
	}
	return (units * type.size) / 1000;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** "2026-12-06" as "Sunday 6 December". Nothing when it is not a date. */
export function longDate(date: string | undefined): string {
	const match = DAY.exec(date ?? "");
	if (!match) {
		return "";
	}
	const day = new Date(
		Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
	);
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "long",
		timeZone: "UTC",
		weekday: "long",
	}).format(day);
}

const PART = /[\u2e80-\u{10ffff}]|[^\s\u2e80-\u{10ffff}]+/gu;

interface Part {
	/** No space between this part and the one before it. */
	glued: boolean;
	text: string;
}

/**
 * Where a line may break: between words, and before or after a Chinese,
 * Japanese or Korean character, which are written without spaces.
 */
function partsOf(text: string): Part[] {
	const parts: Part[] = [];
	let end = -1;
	for (const match of text.matchAll(PART)) {
		parts.push({ glued: match.index === end, text: match[0] });
		end = match.index + match[0].length;
	}
	return parts;
}

/**
 * How many lines a text takes in a box of `width` pixels. A word wider than
 * the box breaks inside, as the slides let it.
 */
export function linesOf(text: string, type: Type, width: number): number {
	const space = widthOf(" ", type);
	let lines = 1;
	let used = 0;
	for (const part of partsOf(text)) {
		const gap = part.glued ? 0 : space;
		const wide = widthOf(part.text, type);
		if (used > 0 && used + gap + wide <= width) {
			used += gap + wide;
			continue;
		}
		if (used > 0) {
			lines += 1;
		}
		// A word wider than the box takes several lines of its own.
		lines += Math.max(0, Math.ceil(wide / width) - 1);
		used = wide > width ? wide % width : wide;
	}
	return lines;
}

/** A heading's font size and the number of lines it takes. */
export interface Heading {
	lines: number;
	size: number;
}

/**
 * The first of `steps`, each a font size with the lines it may take, at
 * which a text fits without breaking a word. Falls back to the last step,
 * where the slide clamps the text.
 */
export function fitHeading(
	text: string,
	width: number,
	steps: [size: number, maxLines: number][],
	type: Omit<Type, "size"> = {}
): Heading {
	const parts = partsOf(text);
	for (const [size, maxLines] of steps) {
		const sized = { ...type, size };
		const lines = linesOf(text, sized, width);
		const unbroken = parts.every((part) => widthOf(part.text, sized) <= width);
		if (unbroken && lines <= maxLines) {
			return { lines, size };
		}
	}
	const last = steps.at(-1);
	const size = last?.[0] ?? 0;
	return {
		lines: Math.min(last?.[1] ?? 1, linesOf(text, { ...type, size }, width)),
		size,
	};
}

/** The lines a text takes in a box, at most `maxLines`. */
export function shownLines(
	text: string,
	type: Type,
	width: number,
	maxLines: number
): number {
	return Math.min(maxLines, linesOf(text, type, width));
}

const SENTENCE_END = /(?<=[.!?])\s+/;

/**
 * The first whole sentences of a text that fit in `maxLines`. When not even
 * the first one fits, the whole text comes back for the slide to clamp.
 */
export function fitSentences(
	text: string,
	type: Type,
	width: number,
	maxLines: number
): { lines: number; text: string } {
	let kept = "";
	for (const sentence of text.split(SENTENCE_END)) {
		const next = kept ? `${kept} ${sentence}` : sentence;
		if (linesOf(next, type, width) > maxLines) {
			break;
		}
		kept = next;
	}
	const shown = kept || text;
	return { lines: shownLines(shown, type, width, maxLines), text: shown };
}

/** A point with the number of lines it may take on the slide. */
export interface FittedPoint {
	lines: number;
	text: string;
}

/**
 * The points that fit in `room` pixels of height, in order. A point takes
 * up to two lines; the last one that fits may be cut to one.
 */
export function fitPoints(
	points: string[],
	type: Type,
	width: number,
	room: number,
	lineHeight: number,
	gap: number
): { height: number; items: FittedPoint[] } {
	const items: FittedPoint[] = [];
	let height = 0;
	for (const text of points) {
		const space = items.length > 0 ? gap : 0;
		const lines = shownLines(text, type, width, 2);
		const fitting = [lines, 1].find(
			(count) => height + space + count * lineHeight <= room
		);
		if (!fitting) {
			break;
		}
		height += space + fitting * lineHeight;
		items.push({ lines: fitting, text });
	}
	return { height, items };
}
