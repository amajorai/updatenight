"use client";

import type { MentionPerson } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import type { Descendant, Path } from "platejs";
import {
	createPlatePlugin,
	type PlateEditor,
	PlateElement,
	type PlateElementProps,
	useFocused,
	useSelected,
} from "platejs/react";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import {
	escapeText,
	fromPostMarkdown,
	type RichNode,
} from "@/src/lib/post-markdown";
import {
	hasMentionMarkdown,
	isMention,
	MENTION_TYPE,
	type MentionNode,
	mentionMarkdown,
	mentionNode,
} from "@/src/lib/post-mention";
import { MENTION_CHIP } from "./mention-link";

/** What is typed after an @ at the cursor: letters, digits, _ . and -. */
const TRIGGER_RE = /(?:^|[\s("'])@([\p{L}\p{N}_.-]{0,24})$/u;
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

/** An @ being typed: where it starts and the words after it so far. */
export interface MentionTrigger {
	end: number;
	path: Path;
	query: string;
	start: number;
}

/** A mention in the editor: one chip that cannot be typed into. */
function MentionElement(props: PlateElementProps) {
	const element = props.element as unknown as MentionNode;
	const selected = useSelected();
	const focused = useFocused();
	return (
		<PlateElement
			{...props}
			as="span"
			attributes={{
				...props.attributes,
				contentEditable: false,
				"data-mention": element.handle,
				"data-mention-name": element.value,
			}}
			className="inline"
		>
			<HoverPreview
				className={cn(MENTION_CHIP, selected && focused && "ring-2 ring-ring")}
				target={{ handle: element.handle, type: "person" }}
			>
				@{element.value}
			</HoverPreview>
			{props.children}
		</PlateElement>
	);
}

/** The words of a fragment with each mention as its saved Markdown. */
function tokenText(nodes: RichNode[]): string {
	return nodes
		.map((node) => {
			if (isMention(node)) {
				return mentionMarkdown(node.handle, node.value);
			}
			return "children" in node ? tokenText(node.children) : node.text;
		})
		.join(
			nodes.some((node) => "children" in node && !isMention(node)) ? "\n" : ""
		);
}

function hasMention(nodes: RichNode[]): boolean {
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

/**
 * Pasted HTML with mentions in it, as copied from a post on the page, as a
 * post's Markdown; null when it has none.
 */
export function htmlMentionsToMarkdown(html: string): string | null {
	if (!html.includes("data-mention")) {
		return null;
	}
	const doc = new DOMParser().parseFromString(html, "text/html");
	let out = "";
	let found = false;
	const walk = (node: Node) => {
		if (node.nodeType === Node.TEXT_NODE) {
			out += escapeText(node.textContent ?? "");
			return;
		}
		if (!(node instanceof HTMLElement)) {
			return;
		}
		const handle = node.dataset.mention;
		const name = node.dataset.mentionName;
		if (handle && name) {
			out += mentionMarkdown(handle, name);
			found = true;
			return;
		}
		if (node.tagName === "BR") {
			out += "\n";
			return;
		}
		const block = BLOCK_TAGS.has(node.tagName);
		if (block) {
			out = blockBreak(out);
		}
		for (const child of node.childNodes) {
			walk(child);
		}
		if (block) {
			out = blockBreak(out);
		}
	};
	walk(doc.body);
	return found ? out.trim() : null;
}

/**
 * Mentions as Plate nodes. A copy keeps each mention as its saved Markdown
 * in the plain text, and a paste of that text, or of a post copied from the
 * page, brings the mentions back as chips.
 */
export const MentionPlugin = createPlatePlugin({
	key: MENTION_TYPE,
	node: {
		component: MentionElement,
		isElement: true,
		isInline: true,
		isMarkableVoid: false,
		isVoid: true,
	},
}).overrideEditor(({ editor, tf: { insertData, setFragmentData } }) => ({
	transforms: {
		insertData(data: DataTransfer) {
			const markdown =
				htmlMentionsToMarkdown(data.getData("text/html")) ??
				(hasMentionMarkdown(data.getData("text/plain"))
					? data.getData("text/plain")
					: null);
			if (markdown && !data.types.includes("application/x-slate-fragment")) {
				editor.tf.insertFragment(fromPostMarkdown(markdown) as Descendant[]);
				return;
			}
			insertData(data);
		},
		setFragmentData(data: DataTransfer, originEvent?: "copy" | "cut" | "drag") {
			setFragmentData(data, originEvent);
			const fragment = editor.api.fragment() as unknown as RichNode[];
			if (hasMention(fragment)) {
				data.setData("text/plain", tokenText(fragment));
			}
		},
	},
}));

/** The @ being typed at the cursor, or null. */
export function mentionTrigger(editor: PlateEditor): MentionTrigger | null {
	const selection = editor.selection;
	if (!(selection && editor.api.isCollapsed())) {
		return null;
	}
	const { offset, path } = selection.anchor;
	const entry = editor.api.node(path);
	const text = (entry?.[0] as { text?: unknown } | undefined)?.text;
	if (typeof text !== "string") {
		return null;
	}
	const match = TRIGGER_RE.exec(text.slice(0, offset));
	if (!match) {
		return null;
	}
	const query = match[1] as string;
	return { end: offset, path, query, start: offset - query.length - 1 };
}

/** Puts the picked person in place of the @ and what was typed after it. */
export function insertMention(
	editor: PlateEditor,
	trigger: MentionTrigger,
	person: Pick<MentionPerson, "displayName" | "handle">
): void {
	editor.tf.withoutNormalizing(() => {
		editor.tf.select({
			anchor: { offset: trigger.start, path: trigger.path },
			focus: { offset: trigger.end, path: trigger.path },
		});
		editor.tf.delete();
		editor.tf.insertNodes(
			mentionNode(person.handle, person.displayName) as unknown as Descendant
		);
		editor.tf.move({ unit: "offset" });
	});
	// A space after the chip, unless one is there already.
	const anchor = editor.selection?.anchor;
	const next = anchor
		? (editor.api.node(anchor.path)?.[0] as { text?: unknown } | undefined)
				?.text
		: undefined;
	const after =
		typeof next === "string" && anchor ? next.charAt(anchor.offset) : "";
	if (after !== " ") {
		editor.tf.insertText(" ");
	}
	editor.tf.focus();
}
