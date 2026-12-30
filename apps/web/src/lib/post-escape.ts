/**
 * Writes words into the Markdown of a post so they read back as the same
 * words: see post-markdown.
 */

import { savedMentions } from "./post-mention";

/** The characters a backslash can stand in front of. */
export const PUNCTUATION_RE = /[\\*_~[\]>\-.)#]/;

const URL_RE = /https?:\/\/[^\s<>]+/g;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;
const LABEL_END_RE = /[\]\n]/g;

export function isWordChar(char: string | undefined): boolean {
	return char !== undefined && WORD_CHAR_RE.test(char);
}

/**
 * Whether the `[` at an index starts a link's words. It is asked for each
 * `[` in turn and looks for the end of the words once for all of them.
 */
function linkAhead(text: string): (at: number) => boolean {
	let end = -1;
	return (at) => {
		if (end < at) {
			LABEL_END_RE.lastIndex = at;
			end = LABEL_END_RE.exec(text)?.index ?? text.length;
		}
		return text.startsWith("](", end);
	};
}

/**
 * Backslashes only the characters that would otherwise turn into styling.
 * `after` is the character that follows the text.
 */
function escapePlain(text: string, after?: string): string {
	const startsLink = linkAhead(text);
	let out = "";
	for (let i = 0; i < text.length; i++) {
		const char = text[i] as string;
		const next = text[i + 1] ?? after;
		const needsEscape =
			char === "*" ||
			(char === "\\" && next !== undefined && PUNCTUATION_RE.test(next)) ||
			(char === "_" && !(isWordChar(text[i - 1]) && isWordChar(next))) ||
			(char === "~" && (next === "~" || text[i - 1] === "~")) ||
			(char === "[" && startsLink(i));
		out += needsEscape ? `\\${char}` : char;
	}
	return out;
}

/** Escapes a run of text, leaving web addresses exactly as typed. */
function escapeWords(text: string, after?: string): string {
	let out = "";
	let last = 0;
	for (const match of text.matchAll(URL_RE)) {
		const start = match.index ?? 0;
		out += escapePlain(text.slice(last, start)) + match[0];
		last = start + match[0].length;
	}
	return out + escapePlain(text.slice(last), after);
}

/** The same, and a saved mention stays a mention: it was never styling. */
export function escapeText(text: string): string {
	let out = "";
	let last = 0;
	for (const { end, start } of savedMentions(text)) {
		out += escapeWords(text.slice(last, start), "[") + text.slice(start, end);
		last = end;
	}
	return out + escapeWords(text.slice(last));
}
