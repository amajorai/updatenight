/**
 * The way from the editor to the Markdown of a community post. The dialect,
 * and the way back, are in post-markdown.
 */

import { escapeText, isWordChar } from "./post-escape";
import { savedLinks, type TextRange } from "./post-link";
import type { RichElement, RichNode, RichText } from "./post-markdown";
import { isMention, mentionMarkdown } from "./post-mention";

const BLOCK_START_RE = /^(\s*)(>|[-*] |\d+[.)] )/;
/** An underscore that would end the italic words around it. */
const ENDS_ITALIC_RE = /_(?![\p{L}\p{N}])/u;
const NEWLINE_RE = /\n/g;

function isElement(node: RichNode): node is RichElement {
	return Array.isArray((node as RichElement).children);
}

/** Whether the nodes are blocks, not words and mentions of one line. */
function hasBlocks(nodes: RichNode[]): boolean {
	return nodes.some((node) => isElement(node) && !isMention(node));
}

/** Texts next to each other that are styled alike, so they share the marks. */
type TextRun = [RichText, ...RichText[]];

function sameStyle(a: RichText, b: RichText): boolean {
	return (
		Boolean(a.bold) === Boolean(b.bold) &&
		Boolean(a.italic) === Boolean(b.italic) &&
		Boolean(a.strikethrough) === Boolean(b.strikethrough)
	);
}

function runsOf(nodes: RichNode[]): (RichElement | TextRun)[] {
	const runs: (RichElement | TextRun)[] = [];
	for (const node of nodes) {
		const last = runs.at(-1);
		if (isElement(node)) {
			runs.push(node);
		} else if (Array.isArray(last) && sameStyle(last[0], node)) {
			last.push(node);
		} else {
			runs.push([node]);
		}
	}
	return runs;
}

/** Where the links with words of their own are, `skipped` characters in. */
function linksOf(run: TextRun, skipped: number): TextRange[] {
	const links: TextRange[] = [];
	let at = -skipped;
	for (const { namedLink, text } of run) {
		for (const { end, start } of namedLink ? savedLinks(text) : []) {
			links.push({ end: at + end, start: at + start });
		}
		at += text.length;
	}
	return links;
}

function markText(run: TextRun, before?: string, after?: string): string {
	// Styling marks must hug the words, so spaces at the edges move outside.
	const text = run.map((leaf) => leaf.text).join("");
	const core = text.trim();
	if (!core) {
		return text;
	}
	const start = text.length - text.trimStart().length;
	const lead = text.slice(0, start);
	const trail = text.slice(start + core.length);
	const links = linksOf(run, start);
	const [{ bold, italic, strikethrough }] = run;
	let out = escapeText(core, links);
	if (italic) {
		// An underscore cannot style part of a word, and one in a link could end
		// the style too early, so those cases use a star.
		const needsStar =
			(!lead && isWordChar(before)) ||
			(!trail && isWordChar(after)) ||
			links.some((link) =>
				ENDS_ITALIC_RE.test(core.slice(link.start, link.end))
			);
		const mark = needsStar ? "*" : "_";
		out = mark + out + mark;
	}
	if (bold) {
		out = `**${out}**`;
	}
	if (strikethrough) {
		out = `~~${out}~~`;
	}
	return lead + out + trail;
}

function edgeChar(
	run: RichElement | TextRun | undefined,
	end: boolean
): string | undefined {
	if (!Array.isArray(run)) {
		return;
	}
	return end ? run.at(-1)?.text.at(-1) : run[0].text[0];
}

function inlineMarkdown(nodes: RichNode[]): string {
	return runsOf(nodes)
		.map((run, index, runs) => {
			if (Array.isArray(run)) {
				return markText(
					run,
					edgeChar(runs[index - 1], true),
					edgeChar(runs[index + 1], false)
				);
			}
			return isMention(run)
				? mentionMarkdown(run.handle, run.value)
				: inlineMarkdown(run.children);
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
		const inner = hasBlocks(node.children)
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
