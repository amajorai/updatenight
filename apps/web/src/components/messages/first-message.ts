import type {
	ConversationDetail,
	MessageContact,
	SentMessage,
} from "@updatenight/types";
import { apiGet, apiPost } from "@/src/lib/api";
import { ApiError, isOfflineError } from "@/src/lib/api-error";
import {
	contactApiPath,
	conversationApiPath,
	messageError,
	sendProblem,
} from "@/src/lib/messages";
import { keepUnsent } from "./send-queue";

export const REFUSED = "You can't message this person right now.";
const NOT_SENT = "Not sent. Try again.";
const NOT_YET = "Not sent. Try again in a minute.";
const UNKNOWN =
	"No answer, so it may have been sent. Try again, it won't arrive twice.";

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;

interface FirstMessage {
	body: string;
	/** The same for the same text, so trying again never sends it twice. */
	clientId: string;
}

type FirstResult = { conversationId: string } | { problem: string };

const contactWith = (handle: string) =>
	apiGet<MessageContact>(contactApiPath(handle));

/**
 * The API takes one first message until the other person accepts. This one is
 * another text: the one before it arrived and only its answer got lost, or it
 * was sent in another tab. Its conversation opens with this text in it, not
 * sent. Without a conversation, a message before it is still on its way.
 */
async function afterConflict(
	handle: string,
	{ body, clientId }: FirstMessage,
	error: ApiError
): Promise<FirstResult> {
	try {
		const { conversationId } = await contactWith(handle);
		if (!conversationId) {
			return { problem: NOT_YET };
		}
		keepUnsent(conversationId, { body, clientId, problem: sendProblem(error) });
		return { conversationId };
	} catch {
		return { problem: NOT_SENT };
	}
}

/** No clear answer came: looks whether the message is there. */
async function afterSilence(
	handle: string,
	clientId: string
): Promise<FirstResult> {
	try {
		const { conversationId } = await contactWith(handle);
		if (!conversationId) {
			return { problem: NOT_SENT };
		}
		// The other person can have written at the same moment.
		const { messages } = await apiGet<ConversationDetail>(
			conversationApiPath(conversationId)
		);
		return messages.some((message) => message.clientId === clientId)
			? { conversationId }
			: { problem: NOT_SENT };
	} catch {
		return { problem: UNKNOWN };
	}
}

/**
 * Sends the first message to somebody. Answers the conversation to open, or
 * why it was not sent. The API answers a message it already has with that
 * message, so trying again with the same id is safe.
 */
export async function sendFirstMessage(
	handle: string,
	message: FirstMessage
): Promise<FirstResult> {
	try {
		const { conversationId } = await apiPost<SentMessage>(
			"/api/messages/conversations",
			{ ...message, handle }
		);
		return { conversationId };
	} catch (error) {
		if (isOfflineError(error)) {
			return { problem: messageError(error, NOT_SENT) };
		}
		if (!(error instanceof ApiError) || error.status >= HTTP_SERVER_ERROR) {
			return await afterSilence(handle, message.clientId);
		}
		if (error.status === HTTP_CONFLICT) {
			return await afterConflict(handle, message, error);
		}
		return {
			problem:
				error.status === HTTP_FORBIDDEN || error.status === HTTP_NOT_FOUND
					? REFUSED
					: messageError(error, NOT_SENT),
		};
	}
}
