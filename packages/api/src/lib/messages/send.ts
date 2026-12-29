import type {
	DirectConversationRecord,
	DirectMessageRecord,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type {
	MessageContact,
	MessageSendState,
	SentMessage,
} from "@updatenight/types";
import { connectedDb } from "../connected-db.ts";
import { findFollowTarget } from "../follows.ts";
import type { overMessageLimit } from "./limits.ts";
import { openingWith, sendStateIn } from "./people.ts";
import { type MessageRefusal, otherMember, pairOf } from "./rules.ts";
import { itemOf } from "./views.ts";

export type SendResult =
	| { created: boolean; sent: SentMessage }
	| { refused: MessageRefusal };

interface Draft {
	body: string;
	clientId: string;
	overLimit: typeof overMessageLimit;
	userId: string;
}

/** After this long, a request whose message was never stored may be retried. */
const LOST_REQUEST_MS = 60_000;

/** The user id behind a public handle, or null; never the viewer's own. */
async function receiverOf(
	handle: string,
	userId: string
): Promise<string | null> {
	const target = await findFollowTarget("person", handle);
	const id = target?.ownerUserId ?? null;
	return id === userId ? null : id;
}

async function findPair(
	userId: string,
	otherId: string
): Promise<DirectConversationRecord | null> {
	const { DirectConversation } = await connectedDb();
	const { pairKey } = pairOf(userId, otherId);
	return (await DirectConversation.findOne({
		pairKey,
	}).lean()) as DirectConversationRecord | null;
}

async function findSent(
	senderId: string,
	clientId: string
): Promise<DirectMessageRecord | null> {
	const { DirectMessage } = await connectedDb();
	return (await DirectMessage.findOne({
		clientId,
		senderId,
	}).lean()) as DirectMessageRecord | null;
}

/**
 * Puts a stored message on top of its conversation, for both people. For a
 * retry (`again`) it only does what the first try did not get to.
 */
async function settle(message: DirectMessageRecord, again: boolean) {
	const { DirectConversation, UserBlock } = await connectedDb();
	const id = message.conversationId;
	const conversation = (await DirectConversation.findOne({
		_id: id,
	}).lean()) as DirectConversationRecord | null;
	if (!conversation) {
		return;
	}
	const accepts =
		conversation.state === "request" &&
		conversation.startedBy !== message.senderId;
	await DirectConversation.updateOne(
		again
			? {
					_id: id,
					$or: [
						{ lastMessageId: null },
						{ lastMessageAt: { $lt: message.createdAt } },
					],
				}
			: { _id: id },
		{
			$addToSet: { unreadFor: otherMember(conversation, message.senderId) },
			$set: {
				hiddenFor: [],
				lastMessageAt: message.createdAt,
				lastMessageId: String(message._id),
				// Writing back to a request accepts it.
				...(accepts ? { state: "open" } : {}),
			},
		}
	);
	// A block that came while the message was on its way hid the conversation,
	// and the update above showed it again.
	const { members } = conversation;
	const blocks = (await UserBlock.find({
		blockedId: { $in: members },
		blockerId: { $in: members },
	}).lean()) as unknown as { blockerId: string }[];
	for (const { blockerId } of blocks) {
		await DirectConversation.updateOne(
			{ _id: id },
			{ $addToSet: { hiddenFor: blockerId }, $pull: { unreadFor: blockerId } }
		);
	}
}

const sentOf = (message: DirectMessageRecord): SentMessage => ({
	conversationId: message.conversationId,
	message: itemOf(message, message.senderId),
});

/** The answer to a retry: the message is stored, so it is not sent again. */
async function sentBefore(
	senderId: string,
	clientId: string
): Promise<SendResult | null> {
	const stored = await findSent(senderId, clientId);
	if (!stored) {
		return null;
	}
	await settle(stored, true);
	return { created: false, sent: sentOf(stored) };
}

/**
 * Whether this is the one message a request may hold. The conversation
 * remembers the client id of that message and since when, so many requests
 * at once still send one. When that message was lost before it was stored,
 * another one can take its place after a minute, for a minute of its own.
 */
async function isRequestMessage(
	conversation: DirectConversationRecord,
	clientId: string
): Promise<boolean> {
	if (conversation.lastMessageId) {
		return false;
	}
	if (conversation.requestClientId === clientId) {
		return true;
	}
	const age = Date.now() - new Date(conversation.requestedAt).getTime();
	if (age < LOST_REQUEST_MS) {
		return false;
	}
	const { DirectConversation } = await connectedDb();
	const claimed = await DirectConversation.updateOne(
		{
			_id: conversation._id,
			lastMessageId: null,
			requestClientId: conversation.requestClientId,
		},
		{ $set: { requestClientId: clientId, requestedAt: new Date() } }
	);
	return claimed.modifiedCount > 0;
}

/**
 * Whether the first message of a conversation may be sent. The conversation
 * can be older than the message, when an earlier try ran into a limit, so
 * what the receiver allows is read again.
 */
async function firstSendState(
	conversation: DirectConversationRecord,
	{ clientId, userId }: Draft
): Promise<MessageSendState> {
	const opening = await openingWith(userId, otherMember(conversation, userId));
	if ("refused" in opening) {
		return opening.refused;
	}
	if (conversation.startedBy !== userId) {
		return "yes";
	}
	if (conversation.state !== opening.state) {
		const { DirectConversation } = await connectedDb();
		await DirectConversation.updateOne(
			{ _id: conversation._id, lastMessageId: null },
			{ $set: { state: opening.state } }
		);
	}
	return opening.state === "open" ||
		(await isRequestMessage(conversation, clientId))
		? "yes"
		: "waiting";
}

/** Sends a message in a conversation the caller already checked is theirs. */
export async function sendMessage(
	conversation: DirectConversationRecord,
	draft: Draft
): Promise<SendResult> {
	const { body, clientId, overLimit, userId } = draft;
	const before = await sentBefore(userId, clientId);
	if (before) {
		return before;
	}
	const send = conversation.lastMessageId
		? (await sendStateIn(conversation, userId)).send
		: await firstSendState(conversation, draft);
	if (send !== "yes") {
		return { refused: send };
	}
	if (await overLimit("message", userId)) {
		return { refused: "limit" };
	}
	const { DirectMessage } = await connectedDb();
	let message: DirectMessageRecord;
	try {
		const created = await DirectMessage.create({
			body,
			clientId,
			conversationId: String(conversation._id),
			senderId: userId,
		});
		message = created.toObject() as DirectMessageRecord;
	} catch (error) {
		// The same message arrived twice at once and the other one was stored.
		const stored = isDuplicateKeyError(error)
			? await sentBefore(userId, clientId)
			: null;
		if (stored) {
			return stored;
		}
		throw error;
	}
	await settle(message, false);
	return { created: true, sent: sentOf(message) };
}

/** Writes to a person by handle; the first message starts the conversation. */
export async function startConversation(
	handle: string,
	draft: Draft
): Promise<SendResult> {
	const { clientId, overLimit, userId } = draft;
	const before = await sentBefore(userId, clientId);
	if (before) {
		return before;
	}
	const otherId = await receiverOf(handle, userId);
	if (!otherId) {
		return { refused: "not-found" };
	}
	let conversation = await findPair(userId, otherId);
	if (!conversation) {
		const opening = await openingWith(userId, otherId);
		if ("refused" in opening) {
			return opening;
		}
		if (await overLimit("conversation", userId)) {
			return { refused: "limit" };
		}
		const { DirectConversation } = await connectedDb();
		const pair = pairOf(userId, otherId);
		try {
			await DirectConversation.create({
				...pair,
				// Shown to nobody until its first message is stored.
				hiddenFor: pair.members,
				lastMessageAt: new Date(),
				requestClientId: clientId,
				requestedAt: new Date(),
				startedBy: userId,
				state: opening.state,
			});
		} catch (error) {
			// Both wrote at the same moment: there is a conversation now.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
		conversation = await findPair(userId, otherId);
	}
	return conversation
		? await sendMessage(conversation, draft)
		: { refused: "not-found" };
}

/** What the Message button of a profile leads to; null for no such person. */
export async function contactOf(
	handle: string,
	userId: string
): Promise<MessageContact | null> {
	const otherId = await receiverOf(handle, userId);
	if (!otherId) {
		return null;
	}
	const conversation = await findPair(userId, otherId);
	if (conversation?.lastMessageId) {
		const { send } = await sendStateIn(conversation, userId);
		return { conversationId: String(conversation._id), send };
	}
	const opening = await openingWith(userId, otherId);
	return {
		conversationId: null,
		send: "refused" in opening ? opening.refused : "yes",
	};
}
