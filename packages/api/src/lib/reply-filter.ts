import { isObjectId } from "@updatenight/db/object-id";
import type { ReplyFilter } from "@updatenight/types";
import mongoose from "mongoose";
import { OPEN_POST, type StoredPost } from "./community-reply-groups.ts";
import { followedTargets } from "./follows.ts";
import { notReported } from "./reported-posts.ts";

/**
 * Which direct replies of a thread the reader asked for: all of them, those
 * of the people they follow, or those the author of the post wrote or
 * answered. Most of what an author says in their thread is an answer one
 * step in, so the reply it answers comes with it.
 */

type Filter = Record<string, unknown>;

interface ShownReplies {
	/** What is shown in the end: a choice that is not there counts as all. */
	show: ReplyFilter;
	/** To add to the filter of the thread. */
	where: Filter;
}

const ALL: ShownReplies = { show: "all", where: {} };

/** The replies in the thread of `post` that its author answered. */
async function answeredByAuthor(
	post: StoredPost,
	hiddenIds: string[]
): Promise<string[]> {
	const { CommunityPost } = await import("@updatenight/db");
	// A thread under a news story or an entry has no first post of its own.
	const thread = post.target
		? {
				"target.itemId": post.target.itemId,
				"target.itemType": post.target.itemType,
			}
		: { rootId: post.rootId ?? post._id.toString() };
	const ids = (await CommunityPost.distinct("replyToId", {
		...thread,
		...OPEN_POST,
		...notReported(hiddenIds),
		authorId: post.authorId,
		deletedAt: null,
		type: "reply",
	})) as unknown[];
	return ids.filter(
		(id): id is string => typeof id === "string" && isObjectId(id)
	);
}

/** What `show` adds to the filter of the direct replies of a thread. */
export async function shownReplies(
	thread: Filter,
	show: ReplyFilter,
	{ hiddenIds, viewerId }: { hiddenIds: string[]; viewerId?: string }
): Promise<ShownReplies> {
	if (show === "following" && viewerId) {
		const people = (await followedTargets(viewerId))
			.filter((follow) => follow.targetKind === "person")
			.map((follow) => follow.targetId);
		return { show, where: { authorId: { $in: people }, deletedAt: null } };
	}
	// Nobody wrote a news story or an entry here.
	if (show === "author" && typeof thread.replyToId === "string") {
		const { CommunityPost } = await import("@updatenight/db");
		const post = await CommunityPost.findById(thread.replyToId)
			.select("authorId rootId target")
			.lean<StoredPost | null>();
		if (!post) {
			return ALL;
		}
		const answered = (await answeredByAuthor(post, hiddenIds)).map(
			// Top is an aggregate, which takes an id only as it is stored.
			(id) => new mongoose.Types.ObjectId(id)
		);
		return {
			show,
			where: {
				// The filter of the thread has an $or and an _id of its own.
				$and: [
					{
						$or: [
							{ authorId: post.authorId, deletedAt: null },
							{ _id: { $in: answered } },
						],
					},
				],
			},
		};
	}
	return ALL;
}
