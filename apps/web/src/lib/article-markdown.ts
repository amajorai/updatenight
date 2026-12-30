/**
 * The Markdown of a long-form article. It is the dialect of a post
 * (post-markdown.ts) with what a longer text needs: headings, code and
 * pictures. HTML is never read as HTML: it stays the plain text it was typed
 * as.
 */

import { isImageLink } from "./articles";
import {
	type BlockToken,
	type InlineToken,
	parseInline,
	parsePost,
} from "./post-markdown";

export type ArticleBlock =
	| BlockToken
	| { kind: "code"; text: string }
	| { kind: "heading"; children: InlineToken[]; level: 2 | 3 }
	| { kind: "image"; alt: string; src: string };

const LINE_BREAK = /\r?\n/;
const FENCE = /^\s*```/;
const HEADING = /^(#{1,6})\s+(\S.*)$/;
const LIST_LINE = /^\s*(?:[-*] +|\d{1,9}[.)] +)/;
const QUOTE_LINE = /^\s*>/;
const IMAGE = /!\[([^\]\n]{0,500})\]\((https:\/\/[^\s)]{1,2048})\)/g;
const INLINE_CODE = /`([^`\n]+)`/g;

/**
 * Styling is not read in a paragraph longer than this: its marks are matched
 * by looking ahead, which a text made for it could turn into a lot of work.
 */
const STYLED_MAX = 4000;

// Inline code is taken out before the styling is read, and put back after, so
// the stars and underscores in it stay as typed. These two characters are for
// private use, so no text loses anything when they are removed from it first.
const HOLD_OPEN = "\uE000";
const HOLD_CLOSE = "\uE001";
const HOLD_MARKS = /[\uE000\uE001]/g;
const HELD = /\uE000(\d+)\uE001/g;

function holdCode(text: string, codes: string[]): string {
	return text.replace(INLINE_CODE, (_all, code: string) => {
		codes.push(code);
		return `${HOLD_OPEN}${codes.length - 1}${HOLD_CLOSE}`;
	});
}

function textWithCode(text: string, codes: readonly string[]): InlineToken[] {
	const tokens: InlineToken[] = [];
	let last = 0;
	for (const match of text.matchAll(HELD)) {
		if (match.index > last) {
			tokens.push({ kind: "text", text: text.slice(last, match.index) });
		}
		tokens.push({ kind: "code", text: codes[Number(match[1])] ?? "" });
		last = match.index + match[0].length;
	}
	if (last < text.length) {
		tokens.push({ kind: "text", text: text.slice(last) });
	}
	return tokens;
}

/** Text that is no place for code, with its backticks again. */
function asTyped(text: string, codes: readonly string[]): string {
	return text.replace(
		HELD,
		(_all, index: string) => `\`${codes[Number(index)] ?? ""}\``
	);
}

function putBack(
	tokens: InlineToken[],
	codes: readonly string[]
): InlineToken[] {
	return tokens.flatMap((token): InlineToken[] => {
		if (token.kind === "text") {
			return textWithCode(token.text, codes);
		}
		if (token.kind === "code") {
			return [token];
		}
		if (token.kind === "mention") {
			return [{ ...token, name: asTyped(token.name, codes) }];
		}
		const children = putBack(token.children, codes);
		if (token.kind === "link") {
			return [{ children, href: asTyped(token.href, codes), kind: "link" }];
		}
		return [{ children, kind: token.kind }];
	});
}

/** The words of one line, with inline code. */
function inlineOf(text: string): InlineToken[] {
	if (text.length > STYLED_MAX) {
		return [{ kind: "text", text }];
	}
	const codes: string[] = [];
	const held = holdCode(text, codes);
	return putBack(parseInline(held), codes);
}

/** Lines without a blank one between them: paragraphs, quotes and lists. */
function textBlocks(lines: readonly string[]): BlockToken[] {
	const source = lines.join("\n");
	const running = lines
		.filter((line) => !LIST_LINE.test(line))
		.reduce((total, line) => total + line.length, 0);
	const longest = Math.max(...lines.map((line) => line.length));
	if (Math.max(running, longest) > STYLED_MAX) {
		return [{ children: [{ kind: "text", text: source }], kind: "paragraph" }];
	}
	const codes: string[] = [];
	return parsePost(holdCode(source, codes)).map((block): BlockToken => {
		if (block.kind === "bullets" || block.kind === "numbers") {
			return {
				...block,
				items: block.items.map((item) => putBack(item, codes)),
			};
		}
		return { ...block, children: putBack(block.children, codes) };
	});
}

type LinePart = { kind: "image"; alt: string; src: string } | string;

/** A line with the pictures in it taken apart; one without them is itself. */
function lineParts(line: string): LinePart[] {
	if (LIST_LINE.test(line) || QUOTE_LINE.test(line)) {
		return [line];
	}
	const parts: LinePart[] = [];
	let last = 0;
	for (const match of line.matchAll(IMAGE)) {
		const [all, alt = "", src = ""] = match;
		if (!isImageLink(src)) {
			continue;
		}
		parts.push(line.slice(last, match.index), { alt, kind: "image", src });
		last = match.index + all.length;
	}
	parts.push(line.slice(last));
	return parts.length === 1
		? parts
		: parts.filter((part) => typeof part !== "string" || part.trim() !== "");
}

/** Splits the Markdown of an article into its blocks, in order. */
export function parseArticle(markdown: string): ArticleBlock[] {
	const blocks: ArticleBlock[] = [];
	let text: string[] = [];
	let code: string[] | null = null;

	const endText = () => {
		if (text.length > 0) {
			blocks.push(...textBlocks(text));
			text = [];
		}
	};
	const endCode = () => {
		if (code && code.length > 0) {
			blocks.push({ kind: "code", text: code.join("\n") });
		}
		code = null;
	};

	for (const line of markdown.replace(HOLD_MARKS, "").split(LINE_BREAK)) {
		if (FENCE.test(line)) {
			if (code) {
				endCode();
			} else {
				endText();
				code = [];
			}
			continue;
		}
		if (code) {
			(code as string[]).push(line);
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading) {
			endText();
			blocks.push({
				children: inlineOf((heading[2] as string).trimEnd()),
				kind: "heading",
				level: (heading[1] as string).length > 2 ? 3 : 2,
			});
			continue;
		}
		if (!line.trim()) {
			endText();
			continue;
		}
		for (const part of lineParts(line)) {
			if (typeof part === "string") {
				text.push(part);
			} else {
				endText();
				blocks.push(part);
			}
		}
	}
	endText();
	// A code block that was never closed runs to the end.
	endCode();
	return blocks;
}
