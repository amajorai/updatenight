import { accountId } from "@updatenight/db/account-removal";
import { deleteOwnPost } from "../community-posts.ts";
import { connectedDb } from "../connected-db.ts";

/** Stands where the author's id was. No account has it. */
const NOBODY = "deleted";

/**
 * Deletes every post and reply of the person the way they would themselves:
 * a post with answers of others stays as a mark without text, photos or
 * likes, any other is removed, and the counts of the thread follow. Then the
 * marks, also those of posts deleted long ago, lose the name, and the posts of
 * others lose the reactions of the person.
 */
export async function removePosts(userId: string): Promise<void> {
	const authorId = accountId(userId);
	const { CommunityPost } = await connectedDb();
	const open = { authorId, deletedAt: null };
	// The newest first: an own answer goes before the post it hangs from, so
	// that one needs no mark.
	const posts = await CommunityPost.find(open)
		.sort({ createdAt: -1, _id: -1 })
		.select("_id")
		.lean<{ _id: unknown }[]>();
	for (const post of posts) {
		await deleteOwnPost(authorId, String(post._id));
	}
	if (await CommunityPost.exists(open)) {
		throw new Error("Posts are left");
	}
	await CommunityPost.updateMany(
		{ authorId, deletedAt: { $ne: null } },
		{ $set: { authorHandle: "", authorId: NOBODY, authorName: "" } }
	);
	const theirs = { by: authorId };
	await CommunityPost.updateMany(
		{
			$or: [
				{ reactions: { $elemMatch: theirs } },
				{ reactionAlerts: { $elemMatch: theirs } },
			],
		},
		{ $pull: { reactionAlerts: theirs, reactions: theirs } },
		{ timestamps: false }
	);
}
