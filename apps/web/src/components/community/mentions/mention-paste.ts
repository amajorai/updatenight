import { escapeText } from "@/src/lib/post-escape";
import type { RichNode } from "@/src/lib/post-markdown";
import {
	hasMentionMarkdown,
	isMention,
	mentionMarkdown,
} from "@/src/lib/post-mention";

/**
 * A longer paste is taken as the editor takes any text, without a look for
 * mentions. A post is far shorter than this.
 */
const MAX_PASTE = 8000;
const MAX_HTML = 200_000;
const MAX_DEPTH = 400;
const TEXT_NODE = 3;
const SLATE_TYPE = "application/x-slate-fragment";
const SLATE_MARK = "data-slate-fragment";
const BLOCK_TAGS = new Set([
	"BLOCKQUOTE",
	"DIV",
	"H1",
	"H2",
	"H3",
	"H4",
	"LI",
	"P",
	"PRE",
]);

/** The parts of a page's node that are read. */
export interface PageNode {
	childNodes: ArrayLike<PageNode>;
	dataset?: Record<string, string | undefined>;
	nodeType: number;
	tagName?: string;
	textContent: string | null;
}

const isBlock = (node: RichNode) => "children" in node && !isMention(node);

/** The words of a fragment with each mention as its saved Markdown. */
export function tokenText(nodes: RichNode[]): string {
	return nodes
		.map((node) => {
			if (isMention(node)) {
				return mentionMarkdown(node.handle, node.value);
			}
			return "children" in node ? tokenText(node.children) : node.text;
		})
		.join(nodes.some(isBlock) ? "\n" : "");
}

export function hasMention(nodes: RichNode[]): boolean {
	return nodes.some(
		(node) =>
			isMention(node) || ("children" in node && hasMention(node.children))
	);
}

/** Ends a block of pasted text with an empty line, once. */
function blockBreak(out: string): string {
	if (!out || out.endsWith("\n\n")) {
		return out;
	}
	return out + (out.endsWith("\n") ? "\n" : "\n\n");
}

/** A part of a page with mentions in it as Markdown; null without one. */
export function pageMarkdown(root: PageNode): string | null {
	let out = "";
	let found = false;
	const walk = (node: PageNode, depth: number) => {
		if (node.nodeType === TEXT_NODE) {
			out += escapeText(node.textContent ?? "");
			return;
		}
		const handle = node.dataset?.mention;
		const name = node.dataset?.mentionName;
		if (handle && name) {
			out += mentionMarkdown(handle, name);
			found = true;
			return;
		}
		if (node.tagName === "BR") {
			out += "\n";
			return;
		}
		if (depth > MAX_DEPTH) {
			return;
		}
		const block = BLOCK_TAGS.has(node.tagName ?? "");
		if (block) {
			out = blockBreak(out);
		}
		for (const child of Array.from(node.childNodes)) {
			walk(child, depth + 1);
		}
		if (block) {
			out = blockBreak(out);
		}
	};
	walk(root, 0);
	return found ? out.trim() : null;
}

function readPage(html: string): PageNode {
	const page = new DOMParser().parseFromString(html, "text/html");
	return page.body as unknown as PageNode;
}

/**
 * Pasted text with mentions in it as a post's Markdown: copied from a post on
 * the page, or a saved mention in plain text. Null when the editor should
 * paste as it always does.
 */
export function pastedMentions(
	data: Pick<DataTransfer, "getData" | "types">,
	read: (html: string) => PageNode = readPage
): string | null {
	const html = data.getData("text/html");
	// Copied from an editor of ours: it brings its own nodes.
	if (data.types.includes(SLATE_TYPE) || html.includes(SLATE_MARK)) {
		return null;
	}
	if (html.length <= MAX_HTML && html.includes("data-mention")) {
		const markdown = pageMarkdown(read(html));
		if (markdown && markdown.length <= MAX_PASTE) {
			return markdown;
		}
	}
	const text = data.getData("text/plain");
	return text.length <= MAX_PASTE && hasMentionMarkdown(text) ? text : null;
}
