import type { client } from "@updatenight/db";

type Database = ReturnType<typeof client.db>;

/**
 * Deletes the direct messages of an account that is being removed: every
 * conversation it is part of with all messages in it, for both people, its
 * settings, its blocks, and the reports that hold one of its messages or
 * that it filed about a message. Messages go before their conversations, so
 * a removal that stopped halfway finds the rest when it runs again, and once
 * more after them, for a message that was stored in between.
 */
export async function removeDirectMessages(
	db: Database,
	userId: string
): Promise<void> {
	const conversations = await db
		.collection("direct_conversations")
		.find({ members: userId })
		.toArray();
	const ids = conversations.map((row) => String(row._id));
	const messages = {
		$or: [{ conversationId: { $in: ids } }, { senderId: userId }],
	};
	await db.collection("direct_messages").deleteMany(messages);
	await db.collection("direct_conversations").deleteMany({ members: userId });
	await db.collection("direct_messages").deleteMany(messages);
	await db.collection("message_settings").deleteMany({ userId });
	await db
		.collection("user_blocks")
		.deleteMany({ $or: [{ blockerId: userId }, { blockedId: userId }] });
	await db.collection("reports").deleteMany({
		$or: [{ reporterId: userId }, { "message.authorId": userId }],
		targetType: "message",
	});
}
