/**
 * The pieces of a Markdown answer that stay as they are when its names are
 * linked: code, links and pictures, also half written ones at the end of an
 * answer that is still coming in, bare addresses and HTML.
 *
 * The text is read once from its end for the tables below and once from its
 * start, so the work grows only with the length of the answer.
 */

const FENCE = /(?:^|\n)[ \t]*(```|~~~)[\s\S]*?(?:\n[ \t]*\1|$)/y;
const ADDRESS = /\b(?:https?:\/\/|www\.)\S+/y;

interface Marks {
	/** From each place the next ">", or the line end before it. */
	angle: Int32Array;
	/** The same for "]". */
	bracket: Int32Array;
	/** The "]" that ends a link text which starts at each place, or -1. */
	label: Int32Array;
	/** The longest row of backticks from each place on. */
	longest: Int32Array;
	/** The same as `angle` for ")". */
	paren: Int32Array;
	/** How many backticks in a row start at each place. */
	ticks: Int32Array;
}

const numberAt = (list: Int32Array, at: number) => list[at] ?? -1;

function nextOf(text: string, sign: string): Int32Array {
	const next = new Int32Array(text.length + 1).fill(text.length);
	for (let at = text.length - 1; at >= 0; at -= 1) {
		const here = text.charAt(at);
		next[at] = here === sign || here === "\n" ? at : numberAt(next, at + 1);
	}
	return next;
}

function labelEnds(text: string, bracket: Int32Array): Int32Array {
	const ends = new Int32Array(text.length + 1).fill(-1);
	for (let at = text.length - 1; at >= 0; at -= 1) {
		const here = text.charAt(at);
		if (here === "]") {
			ends[at] = at;
		} else if (here === "[") {
			// Brackets inside a link text: up to the next "]" on the line.
			const shut = numberAt(bracket, at + 1);
			ends[at] = text.charAt(shut) === "]" ? numberAt(ends, shut + 1) : -1;
		} else if (here !== "\n") {
			ends[at] = numberAt(ends, at + 1);
		}
	}
	return ends;
}

function marksOf(text: string): Marks {
	const bracket = nextOf(text, "]");
	const ticks = new Int32Array(text.length + 1);
	const longest = new Int32Array(text.length + 1);
	for (let at = text.length - 1; at >= 0; at -= 1) {
		ticks[at] = text.charAt(at) === "`" ? numberAt(ticks, at + 1) + 1 : 0;
		longest[at] = Math.max(numberAt(ticks, at), numberAt(longest, at + 1));
	}
	return {
		angle: nextOf(text, ">"),
		bracket,
		label: labelEnds(text, bracket),
		longest,
		paren: nextOf(text, ")"),
		ticks,
	};
}

/** Where the piece of `pattern` that starts at `at` ends, or -1. */
function stuckEnd(pattern: RegExp, text: string, at: number): number {
	pattern.lastIndex = at;
	return pattern.test(text) ? pattern.lastIndex : -1;
}

/** Code in backticks: up to the next row of as many backticks. */
function codeEnd(marks: Marks, at: number): number {
	const count = numberAt(marks.ticks, at);
	let close = at + count;
	if (numberAt(marks.longest, close) < count) {
		return -1;
	}
	while (numberAt(marks.ticks, close) < count) {
		close += 1;
	}
	return close + count;
}

/** A link or picture whose "[" is at `open`, also one cut off in its address. */
function linkEnd(text: string, marks: Marks, open: number): number {
	const shut = numberAt(marks.label, open + 1);
	const after = shut < 0 ? "" : text.charAt(shut + 1);
	if (after === "(") {
		const stop = numberAt(marks.paren, shut + 2);
		return text.charAt(stop) === "\n" ? -1 : Math.min(stop + 1, text.length);
	}
	if (after === "[") {
		const stop = numberAt(marks.bracket, shut + 2);
		return text.charAt(stop) === "]" ? stop + 1 : -1;
	}
	return -1;
}

function tagEnd(text: string, marks: Marks, at: number): number {
	const close = numberAt(marks.angle, at + 1);
	return close > at + 1 && text.charAt(close) === ">" ? close + 1 : -1;
}

/** Where the kept piece that starts at `at` ends, or -1 when none does. */
function keptEnd(text: string, marks: Marks, at: number): number {
	const sign = text.charAt(at);
	if (at === 0 || sign === "\n") {
		const end = stuckEnd(FENCE, text, at);
		if (end >= 0) {
			return end;
		}
	}
	switch (sign) {
		case "`":
			return codeEnd(marks, at);
		case "!":
			return text.charAt(at + 1) === "[" ? linkEnd(text, marks, at + 1) : -1;
		case "[": {
			const end = linkEnd(text, marks, at);
			// A link text that is still open at the end of the answer.
			const open = numberAt(marks.bracket, at + 1) === text.length;
			return end < 0 && open ? text.length : end;
		}
		case "<":
			return tagEnd(text, marks, at);
		case "h":
		case "w":
			return stuckEnd(ADDRESS, text, at);
		default:
			return -1;
	}
}

/** The start and the end of every piece of a text that stays as it is. */
export function keptPieces(text: string): [from: number, to: number][] {
	const marks = marksOf(text);
	const pieces: [number, number][] = [];
	let at = 0;
	while (at < text.length) {
		const end = keptEnd(text, marks, at);
		if (end > at) {
			pieces.push([at, end]);
			at = end;
		} else {
			at += 1;
		}
	}
	return pieces;
}
