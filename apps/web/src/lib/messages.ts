import type {
	ConversationDetail,
	ConversationList,
	DirectMessageItem,
	MessageBox,
} from "@updatenight/types";
import { ApiError, apiErrorText, isOfflineError } from "@/src/lib/api-error";

/** The page of each list of conversations. */
export const BOX_PATHS: Record<MessageBox, string> = {
	messages: "/messages",
	requests: "/messages/requests",
};

export function conversationPath(id: string): string {
	return `/messages/${encodeURIComponent(id)}`;
}

export function conversationApiPath(id: string): string {
	return `/api/messages/conversations/${encodeURIComponent(id)}`;
}

/** What the Message button of a profile asks: is there a conversation. */
export function contactApiPath(handle: string): string {
	return `/api/messages/with/${encodeURIComponent(handle)}`;
}

export function listApiPath(box: MessageBox, before?: string | null): string {
	const more = before ? `&before=${encodeURIComponent(before)}` : "";
	return `/api/messages/conversations?box=${box}${more}`;
}

const LINK_RE = /https?:\/\/[^\s<>]+/gi;
// Punctuation that ends a sentence rather than an address.
const LINK_TAIL_RE = /[.,;:!?)\]*_~'"]+$/;

export interface TextPart {
	/** Set when this part is a web address. */
	href?: string;
	/** Where the part starts, as a key. */
	start: number;
	text: string;
}

/**
 * The words of a message and the web addresses in it. Only http and https
 * become links, and a link always shows its whole address.
 */
export function splitLinks(text: string): TextPart[] {
	const parts: TextPart[] = [];
	let from = 0;
	for (const match of text.matchAll(LINK_RE)) {
		const address = match[0].replace(LINK_TAIL_RE, "");
		if (!URL.canParse(address)) {
			continue;
		}
		if (match.index > from) {
			parts.push({ start: from, text: text.slice(from, match.index) });
		}
		parts.push({ href: address, start: match.index, text: address });
		from = match.index + address.length;
	}
	if (from < text.length) {
		parts.push({ start: from, text: text.slice(from) });
	}
	return parts;
}

/** Two sets of messages as one, each message once, the oldest first. */
export function mergeMessages(
	known: DirectMessageItem[],
	more: DirectMessageItem[]
): DirectMessageItem[] {
	const ids = new Set(known.map((message) => message.id));
	const added = more.filter((message) => !ids.has(message.id));
	if (added.length === 0) {
		return known;
	}
	return [...known, ...added].sort(
		(a, b) => a.sentAt.localeCompare(b.sentAt) || a.id.localeCompare(b.id)
	);
}

/**
 * The messages sent from here that the server's list does not hold yet. A
 * list that starts after one of them has left it behind on an older page.
 */
export function notListed(
	sent: DirectMessageItem[],
	{ hasOlder, messages }: Pick<ConversationDetail, "hasOlder" | "messages">
): DirectMessageItem[] {
	const ids = new Set(messages.map((message) => message.id));
	const from = hasOlder ? (messages[0]?.sentAt ?? "") : "";
	return sent.filter(
		(message) => !ids.has(message.id) && message.sentAt >= from
	);
}

/** A new first page of a list on top of the older pages already loaded. */
export function mergeList(
	shown: ConversationList,
	first: ConversationList
): ConversationList {
	const oldest = first.items.at(-1);
	if (!(oldest && first.nextBefore)) {
		return first;
	}
	const ids = new Set(first.items.map((item) => item.id));
	const older = shown.items.filter(
		(item) => !ids.has(item.id) && item.lastAt < oldest.lastAt
	);
	return older.length > 0
		? { items: [...first.items, ...older], nextBefore: shown.nextBefore }
		: first;
}

/** Messages this close together share one time, under the last of them. */
const RUN_MS = 10 * 60_000;

/** Whether the time stands under a message: at the end of a run. */
export function endsRun(
	message: DirectMessageItem,
	next: DirectMessageItem | undefined
): boolean {
	return !(
		next &&
		next.mine === message.mine &&
		Date.parse(next.sentAt) - Date.parse(message.sentAt) < RUN_MS
	);
}

/** Why a message or another change did not go through, in plain words. */
export function messageError(error: unknown, otherwise: string): string {
	if (isOfflineError(error) && error instanceof Error) {
		return error.message;
	}
	if (error instanceof ApiError && error.status === 429) {
		return "That's a lot in a short time. Try again in a while.";
	}
	return otherwise;
}

/** A message on its way, or one that was not sent. */
export interface UnsentMessage {
	body: string;
	/** Stays the same when it is tried again, so it never arrives twice. */
	clientId: string;
	/** Why it was not sent; null while it is on its way. */
	problem: string | null;
}

const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;

/** The API refused the message for a reason that it says in plain words. */
export function isRefused(error: unknown): boolean {
	return (
		error instanceof ApiError &&
		(error.status === HTTP_FORBIDDEN || error.status === HTTP_CONFLICT)
	);
}

/** Why a message was not sent. */
export function sendProblem(error: unknown): string {
	const reason = isRefused(error) ? apiErrorText(error) : null;
	return reason ?? messageError(error, "Not sent.");
}

/**
 * The unsent messages that did not arrive after all: an answer can get lost
 * on the way back while the message itself is there.
 */
export function stillUnsent(
	unsent: UnsentMessage[],
	messages: DirectMessageItem[]
): UnsentMessage[] {
	const arrived = new Set(messages.map((message) => message.clientId));
	return unsent.filter((item) => !arrived.has(item.clientId));
}
