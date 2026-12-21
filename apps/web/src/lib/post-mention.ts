/**
 * An @mention in a post, kept the way Ryu keeps them: a link with its own
 * scheme, `[@Display Name](user://handle)`. A `]` or `\\` in the name is
 * backslashed. In the editor it is one inline node that cannot be typed into.
 */

import type {
	InlineToken,
	RichElement,
	RichNode,
	RichText,
} from "./post-markdown";

/** The editor's type of a mention node. */
export const MENTION_TYPE = "mention";

/** An @mention in the editor. */
export interface MentionNode extends RichElement {
	/** The handle of the person, which finds their profile. */
	handle: string;
	type: typeof MENTION_TYPE;
	/** The name shown after the @, as it was when it was picked. */
	value: string;
}

const MENTION_RE =
	/^\[@((?:\\.|[^\]\\\n]){1,80})\]\(user:\/\/([a-z0-9][a-z0-9_-]{0,38})\)/i;
const MENTION_ANYWHERE_RE =
	/\[@(?:\\.|[^\]\\\n]){1,80}\]\(user:\/\/[a-z0-9][a-z0-9_-]{0,38}\)/i;
const LABEL_ESCAPE_RE = /\\(.)/g;
const LABEL_SPECIAL_RE = /[\\\]]/g;

function isElement(node: RichNode): node is RichElement {
	return Array.isArray((node as RichElement).children);
}

export function isMention(node: RichNode): node is MentionNode {
	return isElement(node) && node.type === MENTION_TYPE;
}

/** The saved form of a mention. */
export function mentionMarkdown(handle: string, name: string): string {
	const label = name.replace(LABEL_SPECIAL_RE, (char) => `\\${char}`);
	return `[@${label}](user://${handle.toLowerCase()})`;
}

/** Whether some text holds a saved mention, as pasted text may. */
export function hasMentionMarkdown(text: string): boolean {
	return MENTION_ANYWHERE_RE.test(text);
}

/** A mention node for the editor. */
export function mentionNode(handle: string, name: string): MentionNode {
	return {
		children: [{ text: "" }],
		handle: handle.toLowerCase(),
		type: MENTION_TYPE,
		value: name,
	};
}

/** The saved mention at the start of `rest`, or null. */
export function readMention(
	rest: string
): { length: number; token: InlineToken } | null {
	const mention = MENTION_RE.exec(rest);
	if (!mention) {
		return null;
	}
	return {
		length: mention[0].length,
		token: {
			handle: (mention[2] as string).toLowerCase(),
			kind: "mention",
			name: (mention[1] as string).replace(LABEL_ESCAPE_RE, "$1"),
		},
	};
}

/** The words in the editor without any styling, for counting and tags. */
export function toPlainText(nodes: RichNode[]): string {
	return nodes
		.map((node) => {
			if (isMention(node)) {
				return `@${node.value}`;
			}
			return isElement(node)
				? toPlainText(node.children)
				: (node as RichText).text;
		})
		.join(
			nodes.some((node) => isElement(node) && !isMention(node)) ? "\n" : ""
		);
}
