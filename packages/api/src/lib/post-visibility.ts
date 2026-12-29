import { isObjectId } from "@updatenight/db/object-id";

/**
 * Hiding a post or reply and showing it again. A reply is a post, so its
 * parent's reply count follows. Doing either twice changes nothing.
 */

interface ShownPost {
	deletedAt?: Date | null;
	replyToId?: string | null;
}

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
		.select("deletedAt replyToId")
		.lean<ShownPost | null>();
	if (post?.replyToId && !post.deletedAt) {
		await CommunityPost.updateOne(
			{ _id: post.replyToId },
			{ $inc: { replyCount: to === "published" ? 1 : -1 } }
		);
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
