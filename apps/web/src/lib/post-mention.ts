/**
 * An @mention in a post, kept the way Ryu keeps them: a link with its own
 * scheme, `[@Display Name](user://handle)`. In the editor it is one inline
 * node that cannot be typed into.
 *
 * Every pattern here has a fixed upper length, so a long or hostile text
 * costs no more than its length.
 */

import { linkWords } from "./post-link";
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

const MAX_NAME_LENGTH = 80;
/** Longer than any saved mention: an escaped name, a handle and the marks. */
const MAX_MENTION_LENGTH = 220;
const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{0,38}$/;
const MENTION_RE =
	/^\[@((?:\\.|[^\]\\\n]){1,80})\]\(user:\/\/([a-z0-9][a-z0-9_-]{0,38})\)/i;
/** A saved mention anywhere in a text. */
const MENTIONS_RE =
	/\[@((?:\\.|[^\]\\\n]){1,80})\]\(user:\/\/[a-z0-9][a-z0-9_-]{0,38}\)/gi;
const LABEL_ESCAPE_RE = /\\(.)/g;
/** What would end a saved name early, or need an escape in it. */
const UNSAFE_IN_NAME_RE = /[[\]\\\p{Cc}]+/gu;
const SPACES_RE = /\s+/g;

function isElement(node: RichNode): node is RichElement {
	return Array.isArray((node as RichElement).children);
}

export function isMention(node: RichNode): node is MentionNode {
	const { handle, type, value } = node as Partial<MentionNode>;
	return (
		type === MENTION_TYPE &&
		isElement(node) &&
		typeof handle === "string" &&
		typeof value === "string"
	);
}

/** A name that can sit in a saved mention; the handle when none is left. */
function safeName(name: string, handle: string): string {
	const words = name.replace(UNSAFE_IN_NAME_RE, " ").replace(SPACES_RE, " ");
	return words.trim().slice(0, MAX_NAME_LENGTH).trim() || handle;
}

/** The saved form of a mention; plain words when the handle is not one. */
export function mentionMarkdown(handle: string, name: string): string {
	const known = handle.toLowerCase();
	const label = safeName(name, known);
	return HANDLE_RE.test(known) ? `[@${label}](user://${known})` : `@${label}`;
}

/** Whether some text holds a saved mention, as pasted text may. */
export function hasMentionMarkdown(text: string): boolean {
	return text.search(MENTIONS_RE) !== -1;
}

/** Where the saved mentions of a text start and end. */
export function savedMentions(text: string): { end: number; start: number }[] {
	return Array.from(text.matchAll(MENTIONS_RE), (match) => ({
		end: match.index + match[0].length,
		start: match.index,
	}));
}

/** A mention node for the editor. */
export function mentionNode(handle: string, name: string): MentionNode {
	const known = handle.toLowerCase();
	return {
		children: [{ text: "" }],
		handle: known,
		type: MENTION_TYPE,
		value: safeName(name, known),
	};
}

/**
 * A line for the editor: it keeps a text on both sides of every mention, so
 * the cursor can stand there.
 */
export function withTextAround(line: RichNode[]): RichNode[] {
	const out: RichNode[] = [];
	for (const node of line) {
		const last = out.at(-1);
		if (isMention(node) && (last === undefined || isMention(last))) {
			out.push({ text: "" });
		}
		out.push(node);
	}
	const last = out.at(-1);
	return last && isMention(last) ? [...out, { text: "" }] : out;
}

/** The saved mention that starts at `at`, or null. */
export function readMention(
	source: string,
	at: number
): { length: number; token: InlineToken } | null {
	if (source[at] !== "[" || source[at + 1] !== "@") {
		return null;
	}
	const mention = MENTION_RE.exec(source.slice(at, at + MAX_MENTION_LENGTH));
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

/** The words of a text run, with a saved mention read as `@Name`. */
function plainWords(text: string): string {
	return text.replace(
		MENTIONS_RE,
		(_all, name: string) => `@${name.replace(LABEL_ESCAPE_RE, "$1")}`
	);
}

/** The words of one text in the editor. */
function leafWords({ namedLink, text }: RichText): string {
	return plainWords(namedLink ? linkWords(text) : text);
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
				: leafWords(node as RichText);
		})
		.join(
			nodes.some((node) => isElement(node) && !isMention(node)) ? "\n" : ""
		);
}
