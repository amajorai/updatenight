import type { CommunityPostRecord, PostCheckRecord } from "@updatenight/db";
import { hidePost } from "../post-visibility.ts";
import { LONG_WAIT_MS, MAX_TRIES } from "./job.ts";
import { wordsChangedAt } from "./words-changed.ts";

/** The posts that are up although the check could not read them, for admins. */

/** Most checks looked at for the list, the latest first. */
const MAX_UNREAD = 200;
const BODY_CHARS = 300;

export interface UnreadPost {
	article: boolean;
	authorHandle: string;
	authorName: string;
	body: string;
	createdAt: Date;
	/** No more tries: only a person reads it now, unless its words change. */
	gaveUp: boolean;
	id: string;
}

type FailedCheck = Pick<PostCheckRecord, "postId" | "tries">;
type ShownPost = Pick<
	CommunityPostRecord,
	| "_id"
	| "article"
	| "authorHandle"
	| "authorName"
	| "body"
	| "createdAt"
	| "edit"
>;

export async function unreadPosts(now = new Date()): Promise<UnreadPost[]> {
	const { CommunityPost, PostCheck } = await import("@updatenight/db");
	const checks = await PostCheck.find({ result: "failed" })
		.sort({ updatedAt: -1 })
		.limit(MAX_UNREAD)
		.select("postId tries")
		.lean<FailedCheck[]>();
	if (checks.length === 0) {
		return [];
	}
	const tries = new Map(checks.map((check) => [check.postId, check.tries]));
	const posts = await CommunityPost.find({
		_id: { $in: [...tries.keys()] },
		deletedAt: null,
		ownerPublic: true,
		status: "published",
	})
		.sort({ createdAt: -1 })
		.select("article authorHandle authorName body createdAt edit")
		.lean<ShownPost[]>();
	const longAgo = now.getTime() - LONG_WAIT_MS;
	return posts
		.map((post) => ({
			gaveUp: (tries.get(post._id.toString()) ?? 0) >= MAX_TRIES,
			post,
		}))
		.filter(
			({ gaveUp, post }) => gaveUp || wordsChangedAt(post).getTime() < longAgo
		)
		.map(({ gaveUp, post }) => ({
			article: Boolean(post.article),
			authorHandle: post.authorHandle,
			authorName: post.authorName,
			body: (post.body ?? "").slice(0, BODY_CHARS),
			createdAt: post.createdAt,
			gaveUp,
			id: post._id.toString(),
		}));
}

/**
 * An admin has read the post: it stays up or is hidden, and the check leaves
 * it alone until its words change. False when it is not in the list.
 */
export async function settleUnread(
	postId: string,
	action: "hide" | "keep"
): Promise<boolean> {
	const { PostCheck } = await import("@updatenight/db");
	const check = { postId, result: "failed" };
	if (!(await PostCheck.exists(check))) {
		return false;
	}
	if (action === "hide") {
		await hidePost(postId);
	}
	await PostCheck.updateOne(check, {
		$set: { result: action === "hide" ? "held" : "ok" },
	});
	return true;
}
