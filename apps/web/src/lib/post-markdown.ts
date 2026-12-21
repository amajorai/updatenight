/**
 * The small Markdown of a community post. The composer writes it from its
 * editor and the post card reads it back, so both ends agree on one dialect:
 * paragraphs, quotes, bulleted and numbered lists, bold, italic, strikethrough
 * and links. Anything else stays plain text, which also keeps old posts
 * written before the editor looking the way they did.
 *
 * @mentions are Ryu-style links, `[@Name](user://handle)`: see post-mention.
 */

import {
	isMention,
	mentionMarkdown,
	mentionNode,
	readMention,
} from "./post-mention";

export { toPlainText } from "./post-mention";

/** A run of text in the editor, with its marks. */
export interface RichText {
	bold?: boolean;
	italic?: boolean;
	strikethrough?: boolean;
	text: string;
}

/** A block or list part in the editor. */
export interface RichElement {
	children: RichNode[];
	type?: string;
}

export type RichNode = RichElement | RichText;

export type InlineToken =
	| { kind: "text"; text: string }
	| { kind: "bold" | "italic" | "strike"; children: InlineToken[] }
	| { kind: "link"; href: string; children: InlineToken[] }
	| { kind: "mention"; handle: string; name: string };

export type BlockToken =
	| { kind: "paragraph"; children: InlineToken[] }
	| { kind: "quote"; children: InlineToken[] }
	| { kind: "bullets"; items: InlineToken[][] }
	| { kind: "numbers"; items: InlineToken[][]; start: number };

/** How many tags a post can carry (the API allows this many). */
export const MAX_POST_TAGS = 8;

const URL_RE = /https?:\/\/[^\s<>]+/g;
const URL_AT_START_RE = /^https?:\/\/[^\s<>]+/;
const URL_TAIL_RE = /[.,;:!?)\]*_~'"]+$/;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;
const SPACE_RE = /\s/;
const LINK_AHEAD_RE = /^\[[^\]\n]*\]\(/;
const PUNCTUATION_RE = /[\\*_~[\]>\-.)#]/;
const BLOCK_START_RE = /^(\s*)(>|[-*] |\d+[.)] )/;
const QUOTE_LINE_RE = /^\s*> ?/;
const BULLET_LINE_RE = /^\s*[-*] +/;
const NUMBER_LINE_RE = /^\s*(\d{1,9})[.)] +/;
const LINK_RE = /^\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/;
const HASHTAG_RE = /(?:^|[\s(])#([\p{L}\p{N}][\p{L}\p{N}_-]{0,31})/gu;
const EDGE_SPACE_RE = /^(\s*)([\s\S]*?)(\s*)$/;
const LINE_BREAK_RE = /\r?\n/;
const NEWLINE_RE = /\n/g;

function isElement(node: RichNode): node is RichElement {
	return Array.isArray((node as RichElement).children);
}

function isWordChar(char: string | undefined): boolean {
	return char !== undefined && WORD_CHAR_RE.test(char);
}

/** Backslashes only the characters that would otherwise turn into styling. */
function escapePlain(text: string): string {
	let out = "";
	for (let i = 0; i < text.length; i++) {
		const char = text[i] as string;
		const next = text[i + 1];
		const needsEscape =
			char === "*" ||
			(char === "\\" && next !== undefined && PUNCTUATION_RE.test(next)) ||
			(char === "_" && !(isWordChar(text[i - 1]) && isWordChar(next))) ||
			(char === "~" && (next === "~" || text[i - 1] === "~")) ||
			(char === "[" && LINK_AHEAD_RE.test(text.slice(i)));
		out += needsEscape ? `\\${char}` : char;
	}
	return out;
}

/** Escapes a run of text, leaving web addresses exactly as typed. */
export function escapeText(text: string): string {
	let out = "";
	let last = 0;
	for (const match of text.matchAll(URL_RE)) {
		const start = match.index ?? 0;
		out += escapePlain(text.slice(last, start)) + match[0];
		last = start + match[0].length;
	}
	return out + escapePlain(text.slice(last));
}

function markText(node: RichText, before?: string, after?: string): string {
	// Styling marks must hug the words, so spaces at the edges move outside.
	const [, lead = "", core = "", trail = ""] =
		EDGE_SPACE_RE.exec(node.text) ?? [];
	if (!core) {
		return node.text;
	}
	let out = escapeText(core);
	if (node.italic) {
		// An underscore cannot style part of a word, so that case uses a star.
		const insideWord =
			(!lead && isWordChar(before)) || (!trail && isWordChar(after));
		const mark = insideWord ? "*" : "_";
		out = mark + out + mark;
	}
	if (node.bold) {
		out = `**${out}**`;
	}
	if (node.strikethrough) {
		out = `~~${out}~~`;
	}
	return lead + out + trail;
}

function edgeChar(
	node: RichNode | undefined,
	end: boolean
): string | undefined {
	if (!node || isElement(node)) {
		return;
	}
	return end ? node.text.at(-1) : node.text[0];
}

function inlineMarkdown(nodes: RichNode[]): string {
	return nodes
		.map((node, index) => {
			if (isMention(node)) {
				return mentionMarkdown(node.handle, node.value);
			}
			return isElement(node)
				? inlineMarkdown(node.children)
				: markText(
						node,
						edgeChar(nodes[index - 1], true),
						edgeChar(nodes[index + 1], false)
					);
		})
		.join("");
}

/** A paragraph that happens to start like a quote or a list keeps its text. */
function escapeBlockStart(line: string): string {
	return line.replace(BLOCK_START_RE, (_all, indent: string, marker: string) =>
		marker.startsWith(">") || marker.length === 2
			? `${indent}\\${marker}`
			: `${indent}${marker.slice(0, -2)}\\${marker.slice(-2)}`
	);
}

function paragraphMarkdown(nodes: RichNode[]): string {
	return inlineMarkdown(nodes).split("\n").map(escapeBlockStart).join("\n");
}

function listMarkdown(list: RichElement, ordered: boolean): string {
	const lines: string[] = [];
	let number = 1;
	for (const item of list.children) {
		if (!isElement(item)) {
			continue;
		}
		const nested: string[] = [];
		const text = item.children
			.map((part) => {
				if (isElement(part) && (part.type === "ul" || part.type === "ol")) {
					nested.push(listMarkdown(part, part.type === "ol"));
					return "";
				}
				return inlineMarkdown(
					isElement(part) && !isMention(part) ? part.children : [part]
				);
			})
			.join("")
			.replace(NEWLINE_RE, " ");
		lines.push(`${ordered ? `${number}.` : "-"} ${text}`);
		number += 1;
		for (const block of nested) {
			lines.push(...block.split("\n").map((line) => `  ${line}`));
		}
	}
	return lines.join("\n");
}

function blockMarkdown(node: RichNode): string {
	if (!isElement(node)) {
		return paragraphMarkdown([node]);
	}
	if (node.type === "ul" || node.type === "ol") {
		return listMarkdown(node, node.type === "ol");
	}
	if (node.type === "blockquote") {
		const inner = node.children.some(
			(child) => isElement(child) && !isMention(child)
		)
			? node.children.map(blockMarkdown).join("\n")
			: inlineMarkdown(node.children);
		return inner
			.split("\n")
			.map((line) => `> ${line}`)
			.join("\n");
	}
	return paragraphMarkdown(node.children);
}

/** The Markdown of what is in the editor, without empty lines at the ends. */
export function toPostMarkdown(nodes: RichNode[]): string {
	return nodes
		.map(blockMarkdown)
		.filter((block) => block.trim().length > 0)
		.join("\n\n")
		.trim();
}

/** The hashtags typed in a post, lower case, each once, in order. */
export function hashtagsOf(text: string): string[] {
	const tags = new Set<string>();
	for (const match of text.matchAll(HASHTAG_RE)) {
		tags.add((match[1] as string).toLowerCase());
	}
	return [...tags].slice(0, MAX_POST_TAGS);
}

/** Where the closing mark of a styled run sits, or -1 when there is none. */
function closingIndex(source: string, from: number, mark: string): number {
	for (let i = from + 1; i <= source.length - mark.length; i++) {
		if (source[i] === "\\") {
			i += 1;
			continue;
		}
		if (source[i] === "\n" && source[i + 1] === "\n") {
			return -1;
		}
		if (!source.startsWith(mark, i) || SPACE_RE.test(source[i - 1] ?? " ")) {
			continue;
		}
		if (mark === "*" && source[i + 1] === "*") {
			// Part of a bold mark, not the end of this italic run.
			i += 1;
			continue;
		}
		if (mark === "_" && isWordChar(source[i + 1])) {
			continue;
		}
		return i;
	}
	return -1;
}

const STYLES = [
	{ kind: "bold", mark: "**" },
	{ kind: "strike", mark: "~~" },
	{ kind: "italic", mark: "*" },
	{ kind: "italic", mark: "_" },
] as const;

function pushText(tokens: InlineToken[], text: string): void {
	const last = tokens.at(-1);
	if (last?.kind === "text") {
		last.text += text;
	} else {
		tokens.push({ kind: "text", text });
	}
}

/** Reads one styled run, link or address at `at`; null when it is plain text. */
function readSpecial(
	source: string,
	at: number
): { length: number; token: InlineToken } | null {
	const rest = source.slice(at);
	const previous = source[at - 1];

	const mention = readMention(rest);
	if (mention) {
		return mention;
	}

	const link = LINK_RE.exec(rest);
	if (link) {
		return {
			length: link[0].length,
			token: {
				children: parseInline(link[1] as string),
				href: link[2] as string,
				kind: "link",
			},
		};
	}

	if (!isWordChar(previous)) {
		const address = URL_AT_START_RE.exec(rest)?.[0].replace(URL_TAIL_RE, "");
		if (address && address.length > "https://".length) {
			return {
				length: address.length,
				token: {
					children: [{ kind: "text", text: address }],
					href: address,
					kind: "link",
				},
			};
		}
	}

	for (const { kind, mark } of STYLES) {
		if (!rest.startsWith(mark)) {
			continue;
		}
		const after = rest[mark.length];
		if (after === undefined || SPACE_RE.test(after)) {
			continue;
		}
		if (mark === "_" && isWordChar(previous)) {
			continue;
		}
		const end = closingIndex(rest, mark.length, mark);
		if (end === -1) {
			continue;
		}
		return {
			length: end + mark.length,
			token: { children: parseInline(rest.slice(mark.length, end)), kind },
		};
	}
	return null;
}

/** Splits a line of a post into plain text, styled runs and links. */
export function parseInline(source: string): InlineToken[] {
	const tokens: InlineToken[] = [];
	let i = 0;
	while (i < source.length) {
		const char = source[i] as string;
		const next = source[i + 1];
		if (char === "\\" && next !== undefined && PUNCTUATION_RE.test(next)) {
			pushText(tokens, next);
			i += 2;
			continue;
		}
		const special =
			char === "[" ||
			char === "h" ||
			char === "*" ||
			char === "_" ||
			char === "~"
				? readSpecial(source, i)
				: null;
		if (special) {
			tokens.push(special.token);
			i += special.length;
			continue;
		}
		pushText(tokens, char);
		i += 1;
	}
	return tokens;
}

type LineKind = "blank" | "bullets" | "numbers" | "paragraph" | "quote";

function lineKind(line: string): LineKind {
	if (!line.trim()) {
		return "blank";
	}
	if (QUOTE_LINE_RE.test(line)) {
		return "quote";
	}
	if (BULLET_LINE_RE.test(line)) {
		return "bullets";
	}
	if (NUMBER_LINE_RE.test(line)) {
		return "numbers";
	}
	return "paragraph";
}

/** Splits the Markdown of a post into paragraphs, quotes and lists. */
export function parsePost(markdown: string): BlockToken[] {
	const blocks: BlockToken[] = [];
	const lines = markdown.split(LINE_BREAK_RE);
	let i = 0;
	while (i < lines.length) {
		const kind = lineKind(lines[i] as string);
		if (kind === "blank") {
			i += 1;
			continue;
		}
		const group: string[] = [];
		while (i < lines.length && lineKind(lines[i] as string) === kind) {
			group.push(lines[i] as string);
			i += 1;
		}
		if (kind === "bullets") {
			blocks.push({
				items: group.map((line) =>
					parseInline(line.replace(BULLET_LINE_RE, ""))
				),
				kind,
			});
		} else if (kind === "numbers") {
			blocks.push({
				items: group.map((line) =>
					parseInline(line.replace(NUMBER_LINE_RE, ""))
				),
				kind,
				start: Number(NUMBER_LINE_RE.exec(group[0] as string)?.[1] ?? 1),
			});
		} else if (kind === "quote") {
			blocks.push({
				children: parseInline(
					group.map((line) => line.replace(QUOTE_LINE_RE, "")).join("\n")
				),
				kind,
			});
		} else {
			blocks.push({ children: parseInline(group.join("\n")), kind });
		}
	}
	return blocks;
}

interface Marks {
	bold?: boolean;
	italic?: boolean;
	strikethrough?: boolean;
}

function inlineNodes(tokens: InlineToken[], marks: Marks = {}): RichNode[] {
	const out: RichNode[] = [];
	for (const token of tokens) {
		if (token.kind === "text") {
			out.push({ ...marks, text: token.text });
		} else if (token.kind === "mention") {
			// The editor keeps a text on both sides of an inline node.
			if (out.length === 0 || isElement(out.at(-1) as RichNode)) {
				out.push({ ...marks, text: "" });
			}
			out.push(mentionNode(token.handle, token.name), { ...marks, text: "" });
		} else if (token.kind === "link") {
			// The editor has no links: an address stays the words it was typed as.
			out.push(...inlineNodes(token.children, marks));
		} else {
			const mark = token.kind === "strike" ? "strikethrough" : token.kind;
			out.push(...inlineNodes(token.children, { ...marks, [mark]: true }));
		}
	}
	return out.length > 0 ? out : [{ ...marks, text: "" }];
}

function listNode(type: "ol" | "ul", items: InlineToken[][]): RichElement {
	return {
		children: items.map((item) => ({
			children: [{ children: inlineNodes(item), type: "lic" }],
			type: "li",
		})),
		type,
	};
}

/**
 * The editor's content for a post's Markdown, the way back from
 * `toPostMarkdown`: a saved draft or an inserted answer opens in the editor
 * as it was written.
 */
export function fromPostMarkdown(markdown: string): RichNode[] {
	const nodes: RichNode[] = parsePost(markdown).map((block) => {
		if (block.kind === "bullets") {
			return listNode("ul", block.items);
		}
		if (block.kind === "numbers") {
			return listNode("ol", block.items);
		}
		return {
			children: inlineNodes(block.children),
			type: block.kind === "quote" ? "blockquote" : "p",
		};
	});
	return nodes.length > 0 ? nodes : [{ children: [{ text: "" }], type: "p" }];
}
