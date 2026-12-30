import type {
	ConversationDetail,
	DirectMessageItem,
	SentMessage,
} from "@updatenight/types";
import { apiPost } from "@/src/lib/api";
import {
	conversationApiPath,
	isRefused,
	notListed,
	sendProblem,
	stillUnsent,
	type UnsentMessage,
} from "@/src/lib/messages";
import { sentMessages, unsentMessages } from "./message-state";

const NO_MESSAGES: DirectMessageItem[] = [];
const NONE: UnsentMessage[] = [];

/**
 * The last send of each conversation that has one on its way. It is kept here
 * and not in the page, so a message written after a look at another page
 * still waits for the one before it.
 */
const lastSends = new Map<string, Promise<boolean>>();

/** How many conversations have a message on its way, for the tests. */
export const openQueues = () => lastSends.size;

function changeUnsent(
	id: string,
	change: (items: UnsentMessage[]) => UnsentMessage[]
) {
	unsentMessages.sync(id, change(unsentMessages.get(id) ?? NONE));
}

const findUnsent = (id: string, clientId: string) =>
	unsentMessages.get(id)?.find((item) => item.clientId === clientId);

/** Shows a message as unsent; one that is there already keeps its place. */
export function keepUnsent(id: string, item: UnsentMessage) {
	const known = findUnsent(id, item.clientId);
	changeUnsent(id, (items) =>
		known
			? items.map((other) => (other === known ? item : other))
			: [...items, item]
	);
}

export function dropUnsent(id: string, clientId: string) {
	changeUnsent(id, (items) =>
		items.filter((item) => item.clientId !== clientId)
	);
}

/** Sends one message; true when the API refused it. It never throws. */
async function post(id: string, clientId: string): Promise<boolean> {
	const item = findUnsent(id, clientId);
	if (!item) {
		// The conversation was deleted or the viewer signed out meanwhile.
		return false;
	}
	try {
		const { message } = await apiPost<SentMessage>(
			`${conversationApiPath(id)}/messages`,
			{ body: item.body, clientId }
		);
		if (findUnsent(id, clientId)) {
			// First the sent one, then the unsent one: it never leaves the page.
			sentMessages.sync(id, [
				...(sentMessages.get(id) ?? NO_MESSAGES),
				message,
			]);
			dropUnsent(id, clientId);
		}
		return false;
	} catch (error) {
		if (findUnsent(id, clientId)) {
			keepUnsent(id, { ...item, problem: sendProblem(error) });
		}
		return isRefused(error);
	}
}

/**
 * Sends one message of a conversation after the other, so they arrive in this
 * order. Answers true when the API refused it.
 */
export async function queueMessage(
	id: string,
	item: UnsentMessage
): Promise<boolean> {
	keepUnsent(id, item);
	const before = lastSends.get(id) ?? Promise.resolve(false);
	const own = before.then(() => post(id, item.clientId));
	lastSends.set(id, own);
	const refused = await own;
	if (lastSends.get(id) === own) {
		lastSends.delete(id);
	}
	return refused;
}

/** Forgets what the server's own list of the conversation holds by now. */
export function settleSent(id: string, list: ConversationDetail) {
	const sent = sentMessages.get(id) ?? NO_MESSAGES;
	const left = notListed(sent, list);
	if (left.length < sent.length) {
		sentMessages.sync(id, left);
	}
	const unsent = unsentMessages.get(id) ?? NONE;
	const waiting = stillUnsent(unsent, list.messages);
	if (waiting.length < unsent.length) {
		unsentMessages.sync(id, waiting);
	}
}

/** The viewer deleted a message that was just sent. */
export function forgetSent(id: string, messageId: string) {
	const sent = sentMessages.get(id) ?? NO_MESSAGES;
	sentMessages.sync(
		id,
		sent.filter((message) => message.id !== messageId)
	);
}

/** The viewer deleted the conversation: what still waits is not sent. */
export function forgetSends(id: string) {
	unsentMessages.sync(id, NONE);
	sentMessages.sync(id, NO_MESSAGES);
}
