import { z } from "zod";
import { PAGE_CONTEXT_PART } from "./agent-page-path.ts";

/**
 * The pure rules of saved AI chats: which ids a chat may have, how a new
 * turn joins the saved conversation, what part of a long conversation the
 * model reads, and the title a conversation gets. No database here.
 */

/** The most messages one conversation keeps, the newest ones. */
export const MAX_SAVED_MESSAGES = 200;
/** The model reads at most this many of the newest messages... */
export const MODEL_WINDOW_MESSAGES = 32;
/** ...and at most this much of their text. */
export const MODEL_WINDOW_CHARACTERS = 24_000;
/** ...naming at most this many distinct approve-card actions. */
export const MODEL_WINDOW_ACTIONS = 20;
export const MAX_TITLE_LENGTH = 80;
export const CONVERSATION_PAGE_SIZE = 30;

/** A chat id as the page makes it (the AI SDK's ids, or a UUID). */
export const chatIdSchema = z
	.string()
	.regex(/^[A-Za-z0-9_-]{8,64}$/, "Invalid chat id");

export const conversationTitleSchema = z
	.string()
	.trim()
	.min(1)
	.max(MAX_TITLE_LENGTH);

/** The shape every saved message has; anything else is left out on read. */
export interface SavedMessage {
	id: string;
	parts: Record<string, unknown>[];
	role: "assistant" | "user";
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The messages of a stored record that still have the saved shape. */
export function savedMessages(value: unknown): SavedMessage[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter(
		(message): message is SavedMessage =>
			isRecord(message) &&
			typeof message.id === "string" &&
			(message.role === "user" || message.role === "assistant") &&
			Array.isArray(message.parts) &&
			message.parts.every(isRecord)
	);
}

/**
 * The conversation with the member's new turn in it. The page sends its
 * latest message (and, from an older page, its whole history). When that
 * message is already saved (Retry, or an answer that failed), everything
 * from it on is replaced; otherwise it is added after the saved ones. A
 * conversation with nothing saved yet takes what the page sent.
 */
export function mergeTurn<M extends { id: string }>(
	saved: M[],
	incoming: M[]
): M[] {
	const latest = incoming.at(-1);
	if (!latest) {
		return saved;
	}
	if (saved.length === 0) {
		return incoming;
	}
	const at = saved.findIndex((message) => message.id === latest.id);
	return [...(at === -1 ? saved : saved.slice(0, at)), latest];
}

function textOf(message: { parts: unknown[] }): number {
	let total = 0;
	for (const part of message.parts) {
		if (
			isRecord(part) &&
			part.type === "text" &&
			typeof part.text === "string"
		) {
			total += part.text.length;
		} else if (
			isRecord(part) &&
			part.type === PAGE_CONTEXT_PART &&
			isRecord(part.data) &&
			typeof part.data.quote === "string"
		) {
			total += part.data.quote.length;
		}
	}
	return total;
}

function actionIdsOf(message: { parts: unknown[] }): string[] {
	const ids: string[] = [];
	for (const part of message.parts) {
		if (
			isRecord(part) &&
			(part.type === "data-pending-action" ||
				part.type === "data-action-result") &&
			isRecord(part.data) &&
			typeof part.data.actionId === "string"
		) {
			ids.push(part.data.actionId);
		}
	}
	return ids;
}

/**
 * The newest messages the model reads: within the message, text and action
 * limits, always the latest one, and starting at a member's turn.
 */
export function modelWindow<M extends { parts: unknown[]; role: string }>(
	messages: M[]
): M[] {
	const window: M[] = [];
	const actions = new Set<string>();
	let text = 0;
	for (let index = messages.length - 1; index >= 0; index--) {
		const message = messages[index] as M;
		const nextText = text + textOf(message);
		const nextActions = new Set([...actions, ...actionIdsOf(message)]);
		const fits =
			window.length < MODEL_WINDOW_MESSAGES &&
			nextText <= MODEL_WINDOW_CHARACTERS &&
			nextActions.size <= MODEL_WINDOW_ACTIONS;
		if (!fits && window.length > 0) {
			break;
		}
		window.unshift(message);
		text = nextText;
		for (const id of nextActions) {
			actions.add(id);
		}
	}
	while (window.length > 1 && window[0]?.role !== "user") {
		window.shift();
	}
	return window;
}

/** What gets saved: the newest messages, none of them empty. */
export function messagesToSave<M extends { parts: unknown[] }>(
	messages: M[]
): M[] {
	return messages
		.filter((message) => message.parts.length > 0)
		.slice(-MAX_SAVED_MESSAGES);
}

const SPACES = /\s+/g;

/**
 * A conversation's title: the member's first words, on one line, cut at a
 * word near the limit. "New chat" when they wrote nothing yet.
 */
export function conversationTitle(messages: SavedMessage[]): string {
	for (const message of messages) {
		if (message.role !== "user") {
			continue;
		}
		for (const part of message.parts) {
			if (part.type !== "text" || typeof part.text !== "string") {
				continue;
			}
			const line = part.text.replace(SPACES, " ").trim();
			if (!line) {
				continue;
			}
			if (line.length <= MAX_TITLE_LENGTH) {
				return line;
			}
			const cut = line.slice(0, MAX_TITLE_LENGTH - 1);
			const space = cut.lastIndexOf(" ");
			return `${space > MAX_TITLE_LENGTH / 2 ? cut.slice(0, space) : cut}…`;
		}
	}
	return "New chat";
}

/** A page of the history list continues after this conversation. */
export interface ConversationCursor {
	id: string;
	updatedAt: Date;
}

export function encodeConversationCursor(cursor: ConversationCursor): string {
	return `${cursor.updatedAt.getTime()}.${cursor.id}`;
}

const CURSOR = /^(\d{1,15})\.([a-f0-9]{24})$/;

export function decodeConversationCursor(
	value: string
): ConversationCursor | null {
	const match = CURSOR.exec(value);
	if (!match) {
		return null;
	}
	return { updatedAt: new Date(Number(match[1])), id: match[2] as string };
}
