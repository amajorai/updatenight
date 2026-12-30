import {
	AUTO_CHECK_REPORTER,
	type ReportReason,
} from "@updatenight/db/report-kinds";
import type { StoredPost } from "./community-reply-groups.ts";

/**
 * The posts the automatic check holds until an admin has read them, for their
 * author only: everybody else gets the answer of a post that is not there.
 * A post that an admin decided to keep hidden is no longer held.
 */

/** Most held posts shown on a person's own page, the newest first. */
const MAX_HELD = 50;

const HELD = { deletedAt: null, status: "hidden" } as const;

/** The posts that wait for an admin, each with why the check held it. */
async function waitingForReview(posts: StoredPost[]): Promise<StoredPost[]> {
	if (posts.length === 0) {
		return [];
	}
	const { Report } = await import("@updatenight/db");
	const reports = await Report.find({
		reporterId: AUTO_CHECK_REPORTER,
		status: "open",
		targetId: { $in: posts.map((post) => post._id.toString()) },
		targetType: "post",
	})
		.select("reason targetId")
		.lean<{ reason: ReportReason; targetId: string }[]>();
	const reasons = new Map(
		reports.map(({ reason, targetId }) => [targetId, reason])
	);
	return posts.flatMap((post) => {
		const reason = reasons.get(post._id.toString());
		return reason ? [{ ...post, held: { reason } }] : [];
	});
}

/** This held post, when the viewer wrote it; null for anybody else. */
export async function heldForAuthor(
	post: StoredPost,
	viewerId?: string
): Promise<StoredPost | null> {
	if (
		!viewerId ||
		post.authorId !== viewerId ||
		post.status !== HELD.status ||
		post.deletedAt
	) {
		return null;
	}
	const [held] = await waitingForReview([post]);
	return held ?? null;
}

/** All held posts and replies of a person, for that person only. */
export async function heldPostsOf(authorId: string): Promise<StoredPost[]> {
	const { CommunityPost } = await import("@updatenight/db");
	return waitingForReview(
		await CommunityPost.find({ authorId, ...HELD })
			.sort({ createdAt: -1, _id: -1 })
			.limit(MAX_HELD)
			.lean<StoredPost[]>()
	);
}
