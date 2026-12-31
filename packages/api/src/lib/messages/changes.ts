import type {
	DirectConversationRecord,
	DirectMessageRecord,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import type { ReportReason } from "@updatenight/db/report-kinds";
import type { MessageAudience, MessageSettings } from "@updatenight/types";
import { connectedDb } from "../connected-db.ts";
import { fileReport } from "../file-report.ts";
import { loadPeople, personOf } from "./people.ts";
import { otherMember, pairOf, visibleTo } from "./rules.ts";

/** Most blocked people the settings list. */
const BLOCKED_LISTED = 200;
/** Messages before a reported one that the report carries, cut to a length. */
const REPORT_CONTEXT_MESSAGES = 3;
const REPORT_CONTEXT_CHARS = 500;

/** A message of the conversation that this person can still see. */
async function findVisible(
	conversation: DirectConversationRecord,
	userId: string,
	messageId: string
): Promise<DirectMessageRecord | null> {
	if (!isObjectId(messageId)) {
		return null;
	}
	const { DirectMessage } = await connectedDb();
	return (await DirectMessage.findOne({
		_id: messageId,
		...visibleTo(conversation, userId),
	}).lean()) as DirectMessageRecord | null;
}

/** Accepts a request; false when there is none for this person to accept. */
export async function acceptRequest(
	conversation: DirectConversationRecord,
	userId: string
): Promise<boolean> {
	if (conversation.startedBy === userId) {
		return false;
	}
	const { DirectConversation } = await connectedDb();
	await DirectConversation.updateOne(
		{ _id: conversation._id, state: "request" },
		{ $set: { state: "open" } }
	);
	return true;
}

/**
 * Takes the unread mark off a conversation when this person can see no
 * message of the other one from after `readAt`.
 */
async function settleUnread(
	conversation: DirectConversationRecord,
	userId: string,
	readAt: Date | undefined
): Promise<void> {
	const { DirectConversation, DirectMessage } = await connectedDb();
	const unread = await DirectMessage.exists({
		$and: [
			visibleTo(conversation, userId),
			...(readAt ? [{ createdAt: { $gt: readAt } }] : []),
			{ senderId: { $ne: userId } },
		],
	});
	if (!unread) {
		// Only while nothing arrived since the conversation was read above.
		await DirectConversation.updateOne(
			{ _id: conversation._id, lastMessageAt: conversation.lastMessageAt },
			{ $pull: { unreadFor: userId } }
		);
	}
}

/** Remembers how far a person has read. The other person is never told. */
export async function markRead(
	conversation: DirectConversationRecord,
	userId: string,
	messageId: string
): Promise<boolean> {
	const message = await findVisible(conversation, userId, messageId);
	if (!message) {
		return false;
	}
	const { DirectConversation } = await connectedDb();
	const field = `readAt.${userId}`;
	await DirectConversation.updateOne(
		{
			_id: conversation._id,
			$or: [
				{ [field]: { $exists: false } },
				{ [field]: { $lt: message.createdAt } },
			],
		},
		{ $set: { [field]: message.createdAt } }
	);
	await settleUnread(conversation, userId, message.createdAt);
	return true;
}

/**
 * Deletes a conversation for one person: gone from their lists, and its
 * messages up to now from their view. What both deleted is deleted for good.
 */
export async function clearConversation(
	conversation: DirectConversationRecord,
	userId: string
): Promise<void> {
	const { DirectConversation, DirectMessage } = await connectedDb();
	const now = new Date();
	await DirectConversation.updateOne(
		{ _id: conversation._id },
		{
			$addToSet: { hiddenFor: userId },
			$pull: { unreadFor: userId },
			$set: { [`clearedAt.${userId}`]: now },
		}
	);
	const current = (await DirectConversation.findOne({
		_id: conversation._id,
	}).lean()) as DirectConversationRecord | null;
	const otherId = otherMember(conversation, userId);
	// The other person may have deleted some of the messages one by one.
	await DirectMessage.deleteMany({
		conversationId: String(conversation._id),
		createdAt: { $lte: now },
		deletedFor: otherId,
	});
	const theirs = current?.clearedAt?.[otherId];
	if (theirs) {
		await DirectMessage.deleteMany({
			conversationId: String(conversation._id),
			createdAt: { $lte: theirs < now ? theirs : now },
		});
	}
}

/** Deletes one message for one person, for good once both did. */
export async function deleteMessage(
	conversation: DirectConversationRecord,
	userId: string,
	messageId: string
): Promise<boolean> {
	const message = await findVisible(conversation, userId, messageId);
	if (!message) {
		return false;
	}
	const { DirectMessage } = await connectedDb();
	await DirectMessage.updateOne(
		{ _id: message._id },
		{ $addToSet: { deletedFor: userId } }
	);
	const otherId = otherMember(conversation, userId);
	const theirs = conversation.clearedAt?.[otherId];
	const goneForThem = theirs !== undefined && theirs >= message.createdAt;
	await DirectMessage.deleteOne({
		_id: message._id,
		$and: [
			{ deletedFor: userId },
			...(goneForThem ? [] : [{ deletedFor: otherId }]),
		],
	});
	// It may have been the last unread one, and then nothing is left to read.
	await settleUnread(conversation, userId, conversation.readAt?.[userId]);
	return true;
}

/** Blocks the other person of a conversation and hides it from the lists. */
export async function blockOther(
	conversation: DirectConversationRecord,
	userId: string
): Promise<void> {
	const { DirectConversation, UserBlock } = await connectedDb();
	const pair = {
		blockedId: otherMember(conversation, userId),
		blockerId: userId,
	};
	try {
		await UserBlock.updateOne(pair, { $setOnInsert: pair }, { upsert: true });
	} catch (error) {
		// Two requests raced to insert the same block: it is there.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
	await DirectConversation.updateOne(
		{ _id: conversation._id },
		{ $addToSet: { hiddenFor: userId }, $pull: { unreadFor: userId } }
	);
}

/** Lifts a block; the conversation is back unless it was deleted. */
export async function unblock(
	userId: string,
	blockedId: string
): Promise<void> {
	const { DirectConversation, UserBlock } = await connectedDb();
	await UserBlock.deleteOne({ blockedId, blockerId: userId });
	const { pairKey } = pairOf(userId, blockedId);
	const conversation = (await DirectConversation.findOne({
		pairKey,
	}).lean()) as DirectConversationRecord | null;
	const cleared = conversation?.clearedAt?.[userId];
	const shows =
		conversation?.lastMessageId &&
		!(cleared && cleared >= conversation.lastMessageAt);
	if (conversation && shows) {
		await DirectConversation.updateOne(
			{ _id: conversation._id },
			{ $pull: { hiddenFor: userId } }
		);
	}
}

/** Lifts one of the person's own blocks by its id; false when not theirs. */
export async function unblockById(
	userId: string,
	blockId: string
): Promise<boolean> {
	if (!isObjectId(blockId)) {
		return false;
	}
	const { UserBlock } = await connectedDb();
	const block = (await UserBlock.findOne({
		_id: blockId,
		blockerId: userId,
	}).lean()) as { blockedId: string } | null;
	if (!block) {
		return false;
	}
	await unblock(userId, block.blockedId);
	return true;
}

export async function readSettings(userId: string): Promise<MessageSettings> {
	const { MessageSettings: Settings, UserBlock } = await connectedDb();
	const [settings, blocks] = await Promise.all([
		Settings.findOne({ userId }).select("allow").lean() as unknown as Promise<{
			allow?: MessageAudience;
		} | null>,
		UserBlock.find({ blockerId: userId })
			.sort({ createdAt: -1 })
			.limit(BLOCKED_LISTED)
			.lean() as unknown as Promise<
			{ _id: unknown; blockedId: string; createdAt: Date }[]
		>,
	]);
	const people = await loadPeople(blocks.map((block) => block.blockedId));
	return {
		allow: settings?.allow ?? "everyone",
		blocked: blocks.map((block) => ({
			...personOf(people, block.blockedId),
			id: String(block._id),
			since: new Date(block.createdAt).toISOString(),
		})),
	};
}

export async function saveAudience(
	userId: string,
	allow: MessageAudience
): Promise<void> {
	const { MessageSettings: Settings } = await connectedDb();
	const update = { $set: { allow } };
	try {
		await Settings.updateOne({ userId }, update, { upsert: true });
	} catch (error) {
		// Two first saves raced on the upsert; the record exists now.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		await Settings.updateOne({ userId }, update);
	}
}

/**
 * Reports a message of the other person. The report takes a copy of that
 * message and the few before it; admins read the copy, never the
 * conversation. False when there is no such message to report.
 */
export async function reportMessage(
	conversation: DirectConversationRecord,
	userId: string,
	messageId: string,
	{ note, reason }: { note?: string; reason: ReportReason }
): Promise<boolean> {
	const message = await findVisible(conversation, userId, messageId);
	if (!message || message.senderId === userId) {
		return false;
	}
	const { DirectMessage } = await connectedDb();
	const [people, earlier] = await Promise.all([
		loadPeople([message.senderId]),
		DirectMessage.find({
			$and: [
				visibleTo(conversation, userId),
				{ createdAt: { $lt: message.createdAt } },
			],
		})
			.sort({ createdAt: -1, _id: -1 })
			.limit(REPORT_CONTEXT_MESSAGES)
			.lean() as unknown as Promise<DirectMessageRecord[]>,
	]);
	const author = personOf(people, message.senderId);
	await fileReport(userId, {
		message: {
			authorHandle: author.handle ?? "",
			authorId: message.senderId,
			authorName: author.name,
			body: message.body,
			context: earlier.reverse().map((row) => ({
				body: row.body.slice(0, REPORT_CONTEXT_CHARS),
				byAuthor: row.senderId === message.senderId,
			})),
			sentAt: message.createdAt,
		},
		note,
		reason,
		targetId: messageId,
		targetType: "message",
	});
	return true;
}
