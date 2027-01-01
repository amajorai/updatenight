import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { forgetLiveCounts } from "./live-counts-cache.ts";

/** The most posts a reply's count change walks up through. */
const MAX_COUNT_WALK = 200;

/**
 * Adds `change` to the reply count of the post a reply answers and of every
 * post above it, so each count holds all the replies under its post, at any
 * depth. Stops at a post that is not published: it is already off the
 * counts above it. A news story or a tool counts its replies when it is
 * read, so there only the kept count goes.
 */
export async function countUpTheThread(
	reply: Partial<Pick<CommunityPostRecord, "replyToId" | "target">>,
	change: number
) {
	const { CommunityPost } = await import("@updatenight/db");
	let nextId = reply.replyToId ?? null;
	for (
		let step = 0;
		nextId && isObjectId(nextId) && step < MAX_COUNT_WALK;
		step += 1
	) {
		const parent = await CommunityPost.findOneAndUpdate(
			{ _id: nextId },
			{ $inc: { replyCount: change } },
			{ new: true }
		)
			.select("_id replyToId status")
			.lean<Pick<CommunityPostRecord, "_id" | "replyToId" | "status"> | null>();
		forgetLiveCounts(`post:${nextId}`);
		nextId = parent?.status === "published" ? (parent.replyToId ?? null) : null;
	}
	if (reply.target) {
		forgetLiveCounts(`${reply.target.itemType}:${reply.target.itemId}`);
	}
}
