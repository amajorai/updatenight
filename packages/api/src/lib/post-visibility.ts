import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { countUpTheThread } from "./thread-counts.ts";

/**
 * Hiding a post or reply and showing it again. A reply is a post, so the
 * reply counts above it follow. Doing either twice changes nothing.
 */

type ShownPost = Partial<
	Pick<CommunityPostRecord, "deletedAt" | "replyCount" | "replyToId" | "target">
>;

async function changeStatus(
	id: string,
	from: "hidden" | "published",
	to: "hidden" | "published",
	match: Record<string, unknown>
): Promise<boolean> {
	if (!isObjectId(id)) {
		return false;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOneAndUpdate(
		{ ...match, _id: id, status: from },
		{ $set: { status: to } }
	)
		.select("deletedAt replyCount replyToId target")
		.lean<ShownPost | null>();
	if (post?.replyToId || post?.target) {
		// The replies under it leave the thread and come back with it. One its
		// author deleted is off the counts already.
		const counted = (post.deletedAt ? 0 : 1) + (post.replyCount ?? 0);
		await countUpTheThread(post, to === "published" ? counted : -counted);
	}
	return Boolean(post);
}

/** Hides a published post; `match` narrows it, such as to a text just read. */
export function hidePost(
	id: string,
	match: Record<string, unknown> = {}
): Promise<boolean> {
	return changeStatus(id, "published", "hidden", match);
}

/** Shows a hidden post again. */
export function showPost(id: string): Promise<boolean> {
	return changeStatus(id, "hidden", "published", {});
}
