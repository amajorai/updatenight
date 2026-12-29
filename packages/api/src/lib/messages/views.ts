import type {
	DirectConversationRecord,
	DirectMessageRecord,
} from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	ConversationDetail,
	ConversationList,
	ConversationSummary,
	DirectMessageItem,
	MessageBox,
	UnreadMessages,
} from "@updatenight/types";
import { connectedDb } from "../connected-db.ts";
import { loadPeople, personOf, sendStateIn } from "./people.ts";
import { isOwnRequest, listText, otherMember, visibleTo } from "./rules.ts";

export const CONVERSATIONS_PER_PAGE = 30;
export const MESSAGES_PER_PAGE = 30;
/** Most messages one check for new ones answers. */
const NEW_MESSAGES = 50;
/**
 * A check for new messages looks this much further back than the last one the
 * app has: two servers stamp times with their own clocks, and a message can
 * be stored a moment after a later one. The app drops what it already has.
 */
const OVERLAP_MS = 10_000;

/** A message as one of the two people sees it. */
export function itemOf(
	message: DirectMessageRecord,
	userId: string
): DirectMessageItem {
	const mine = message.senderId === userId;
	return {
		body: message.body,
		...(mine ? { clientId: message.clientId } : {}),
		id: String(message._id),
		mine,
		sentAt: new Date(message.createdAt).toISOString(),
	};
}

/**
 * A conversation by id, only when the user is one of its two people. Null
 * for somebody else's as for one that does not exist, so the routes give
 * both the same answer.
 */
export async function findMine(
	id: string,
	userId: string
): Promise<DirectConversationRecord | null> {
	if (!isObjectId(id)) {
		return null;
	}
	const { DirectConversation } = await connectedDb();
	return (await DirectConversation.findOne({
		_id: id,
		members: userId,
	}).lean()) as DirectConversationRecord | null;
}

/** What belongs in a box: requests to decide on, or everything else. */
function boxFilter(box: MessageBox, userId: string) {
	return {
		hiddenFor: { $ne: userId },
		members: userId,
		...(box === "requests"
			? { startedBy: { $ne: userId }, state: "request" }
			: { $or: [{ state: "open" }, { startedBy: userId }] }),
	};
}

export async function countUnread(userId: string): Promise<UnreadMessages> {
	const { DirectConversation } = await connectedDb();
	const count = (box: MessageBox) =>
		DirectConversation.countDocuments({
			...boxFilter(box, userId),
			unreadFor: userId,
		});
	const [messages, requests] = await Promise.all([
		count("messages"),
		count("requests"),
	]);
	return { messages, requests };
}

/** Unread messages per conversation, for the ones that have any. */
async function unreadCounts(
	rows: DirectConversationRecord[],
	userId: string
): Promise<Map<string, number>> {
	const waiting = rows.filter((row) => row.unreadFor.includes(userId));
	if (waiting.length === 0) {
		return new Map();
	}
	const { DirectMessage } = await connectedDb();
	const groups = (await DirectMessage.aggregate([
		{
			$match: {
				$or: waiting.map((row) => {
					const readAt = row.readAt?.[userId];
					const visible = visibleTo(row, userId);
					return {
						$and: [
							visible,
							{ senderId: { $ne: userId } },
							...(readAt ? [{ createdAt: { $gt: readAt } }] : []),
						],
					};
				}),
			},
		},
		{ $group: { _id: "$conversationId", count: { $sum: 1 } } },
	])) as { _id: string; count: number }[];
	return new Map(groups.map((group) => [String(group._id), group.count]));
}

/** The last message of each conversation, for those who still have it. */
async function lastMessages(
	rows: DirectConversationRecord[],
	userId: string
): Promise<Map<string, DirectMessageRecord>> {
	const { DirectMessage } = await connectedDb();
	const ids = rows.flatMap((row) => row.lastMessageId ?? []);
	const found = (await DirectMessage.find({
		_id: { $in: ids },
		deletedFor: { $ne: userId },
	}).lean()) as unknown as DirectMessageRecord[];
	return new Map(found.map((message) => [message.conversationId, message]));
}

/** One page of a person's conversations, the newest first. */
export async function listConversations(
	userId: string,
	box: MessageBox,
	before?: Date
): Promise<ConversationList> {
	const { DirectConversation } = await connectedDb();
	const found = (await DirectConversation.find({
		...boxFilter(box, userId),
		...(before ? { lastMessageAt: { $lt: before } } : {}),
	})
		.sort({ lastMessageAt: -1 })
		.limit(CONVERSATIONS_PER_PAGE + 1)
		.lean()) as unknown as DirectConversationRecord[];
	const rows = found.slice(0, CONVERSATIONS_PER_PAGE);
	const [people, last, unread] = await Promise.all([
		loadPeople(rows.map((row) => otherMember(row, userId))),
		lastMessages(rows, userId),
		unreadCounts(rows, userId),
	]);
	const items = rows.map((row): ConversationSummary => {
		const id = String(row._id);
		const message = last.get(id);
		return {
			id,
			last: message
				? { mine: message.senderId === userId, text: listText(message.body) }
				: null,
			lastAt: new Date(row.lastMessageAt).toISOString(),
			person: personOf(people, otherMember(row, userId)),
			unread: unread.get(id) ?? 0,
			waiting: isOwnRequest(row, userId),
		};
	});
	return {
		items,
		nextBefore:
			found.length > rows.length ? (items.at(-1)?.lastAt ?? null) : null,
	};
}

export interface MessageWindow {
	/** Messages from about this time on: the check for new ones. */
	after?: Date;
	/** The messages before this one: older pages. */
	beforeId?: string;
}

/** The messages of a window, oldest first; null for an unknown `beforeId`. */
async function messagesIn(
	conversation: DirectConversationRecord,
	userId: string,
	{ after, beforeId }: MessageWindow
) {
	const { DirectMessage } = await connectedDb();
	const visible = visibleTo(conversation, userId);
	if (after) {
		const from = new Date(after.getTime() - OVERLAP_MS);
		const rows = (await DirectMessage.find({
			$and: [visible, { createdAt: { $gte: from } }],
		})
			.sort({ createdAt: 1, _id: 1 })
			.limit(NEW_MESSAGES)
			.lean()) as unknown as DirectMessageRecord[];
		return { hasOlder: false, rows };
	}
	let older: Record<string, unknown> = {};
	if (beforeId) {
		const from = isObjectId(beforeId)
			? ((await DirectMessage.findOne({
					_id: beforeId,
					...visible,
				}).lean()) as DirectMessageRecord | null)
			: null;
		if (!from) {
			return null;
		}
		older = {
			$or: [
				{ createdAt: { $lt: from.createdAt } },
				{ _id: { $lt: from._id }, createdAt: from.createdAt },
			],
		};
	}
	const found = (await DirectMessage.find({ $and: [visible, older] })
		.sort({ createdAt: -1, _id: -1 })
		.limit(MESSAGES_PER_PAGE + 1)
		.lean()) as unknown as DirectMessageRecord[];
	return {
		hasOlder: found.length > MESSAGES_PER_PAGE,
		rows: found.slice(0, MESSAGES_PER_PAGE).reverse(),
	};
}

/** A conversation with one window of its messages. */
export async function readConversation(
	conversation: DirectConversationRecord,
	userId: string,
	range: MessageWindow
): Promise<ConversationDetail | null> {
	const otherId = otherMember(conversation, userId);
	const [found, people, standing] = await Promise.all([
		messagesIn(conversation, userId, range),
		loadPeople([otherId]),
		sendStateIn(conversation, userId),
	]);
	if (!found) {
		return null;
	}
	return {
		...standing,
		hasOlder: found.hasOlder,
		id: String(conversation._id),
		messages: found.rows.map((row) => itemOf(row, userId)),
		person: personOf(people, otherId),
		request:
			conversation.state === "request" && conversation.startedBy !== userId,
	};
}
