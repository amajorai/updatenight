import {
	CONVERSATION_PAGE_SIZE,
	type ConversationCursor,
	conversationTitle,
	decodeConversationCursor,
	encodeConversationCursor,
	messagesToSave,
	type SavedMessage,
	savedMessages,
} from "./agent-conversation-turns.ts";

/**
 * The saved AI chats of each member (the AgentConversation collection).
 * Every call takes the member's id from the session; a chat id that is not
 * theirs reads as missing.
 */

export interface ConversationSummary {
	id: string;
	messageCount: number;
	title: string;
	updatedAt: string;
}

export interface ConversationPage {
	items: ConversationSummary[];
	nextCursor: string | null;
}

export interface Conversation extends ConversationSummary {
	messages: SavedMessage[];
}

interface ConversationRow {
	_id: { toString(): string };
	chatId: string;
	messageCount?: number;
	messages?: unknown;
	renamed?: boolean;
	title: string;
	updatedAt: Date;
}

export class ConversationCursorError extends Error {
	constructor() {
		super("Invalid cursor");
		this.name = "ConversationCursorError";
	}
}

async function collection() {
	const [{ connectMongo }, { AgentConversation }] = await Promise.all([
		import("@updatenight/db"),
		import("@updatenight/db/models/agent-conversation.model"),
	]);
	await connectMongo();
	return AgentConversation;
}

function summary(row: ConversationRow): ConversationSummary {
	return {
		id: row.chatId,
		messageCount: row.messageCount ?? 0,
		title: row.title,
		updatedAt: row.updatedAt.toISOString(),
	};
}

/** The member's conversations, last changed first, a page at a time. */
export async function listConversations(
	userId: string,
	cursor?: string
): Promise<ConversationPage> {
	const AgentConversation = await collection();
	let after: ConversationCursor | null = null;
	if (cursor) {
		after = decodeConversationCursor(cursor);
		if (!after) {
			throw new ConversationCursorError();
		}
	}
	const filter: Record<string, unknown> = { userId };
	if (after) {
		const { Types } = await import("mongoose");
		const id = new Types.ObjectId(after.id);
		filter.$or = [
			{ updatedAt: { $lt: after.updatedAt } },
			{ updatedAt: after.updatedAt, _id: { $lt: id } },
		];
	}
	const rows = (await AgentConversation.find(filter, {
		chatId: 1,
		messageCount: 1,
		title: 1,
		updatedAt: 1,
	})
		.sort({ updatedAt: -1, _id: -1 })
		.limit(CONVERSATION_PAGE_SIZE + 1)
		.lean()) as ConversationRow[];
	const page = rows.slice(0, CONVERSATION_PAGE_SIZE);
	const last = page.at(-1);
	return {
		items: page.map(summary),
		nextCursor:
			rows.length > CONVERSATION_PAGE_SIZE && last
				? encodeConversationCursor({
						id: last._id.toString(),
						updatedAt: last.updatedAt,
					})
				: null,
	};
}

/** One conversation with its messages, or null when the member has none by that id. */
export async function getConversation(
	userId: string,
	chatId: string
): Promise<Conversation | null> {
	const AgentConversation = await collection();
	const row = (await AgentConversation.findOne({
		userId,
		chatId,
	}).lean()) as ConversationRow | null;
	if (!row) {
		return null;
	}
	return { ...summary(row), messages: savedMessages(row.messages) };
}

/** The saved messages of a conversation, none when it is new. */
export async function loadConversationMessages(
	userId: string,
	chatId: string
): Promise<SavedMessage[]> {
	const AgentConversation = await collection();
	const row = (await AgentConversation.findOne(
		{ userId, chatId },
		{ messages: 1 }
	).lean()) as Pick<ConversationRow, "messages"> | null;
	return savedMessages(row?.messages);
}

/**
 * Saves the conversation's messages, making it on the first turn. The title
 * follows the member's first words until they rename it. With `create` off
 * a conversation that was deleted meanwhile stays deleted.
 */
export async function saveConversation(
	userId: string,
	chatId: string,
	messages: SavedMessage[],
	{ create }: { create: boolean } = { create: true }
): Promise<void> {
	const AgentConversation = await collection();
	const kept = messagesToSave(messages);
	const title = conversationTitle(kept);
	await AgentConversation.updateOne(
		{ userId, chatId },
		{
			$set: { messages: kept, messageCount: kept.length },
			$setOnInsert: { renamed: false, title },
		},
		{ upsert: create }
	);
	await AgentConversation.updateOne(
		{ userId, chatId, renamed: { $ne: true }, title: { $ne: title } },
		{ $set: { title } },
		{ timestamps: false }
	);
}

/** Renames a conversation; null when the member has none by that id. */
export async function renameConversation(
	userId: string,
	chatId: string,
	title: string
): Promise<ConversationSummary | null> {
	const AgentConversation = await collection();
	const row = (await AgentConversation.findOneAndUpdate(
		{ userId, chatId },
		{ $set: { title, renamed: true } },
		{
			returnDocument: "after",
			projection: { chatId: 1, messageCount: 1, title: 1, updatedAt: 1 },
			timestamps: false,
		}
	).lean()) as ConversationRow | null;
	return row ? summary(row) : null;
}

/** Deletes a conversation; false when the member has none by that id. */
export async function deleteConversation(
	userId: string,
	chatId: string
): Promise<boolean> {
	const AgentConversation = await collection();
	const result = await AgentConversation.deleteOne({ userId, chatId });
	if (result.deletedCount !== 1) {
		return false;
	}
	const { deleteChatPictures } = await import("./agent-pictures.ts");
	await deleteChatPictures(userId, chatId);
	return true;
}
