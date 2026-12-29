import type { CommunityPostRecord, PostCheckRecord } from "@updatenight/db";
import { AUTO_CHECK_REPORTER } from "@updatenight/db/report-kinds";
import { hidePost } from "../post-visibility.ts";
import type { PostCheckStore } from "./job.ts";

/** Most posts read in one run, the newest changes first. */
const READ_LIMIT = 500;

/** Read with its photos' descriptions; a post without photos has none. */
type ReadPost = Pick<CommunityPostRecord, "_id" | "body" | "tags"> & {
	attachments?: readonly { alt?: string | null }[] | null;
};

/** The check's records, posts and reports in the database. */
export const postCheckStore: PostCheckStore = {
	async recentPosts(since) {
		const { CommunityPost } = await import("@updatenight/db");
		// A post of a member with a private profile is read once it goes public.
		const posts = await CommunityPost.find({
			deletedAt: null,
			ownerPublic: true,
			status: "published",
			updatedAt: { $gte: since },
		})
			.sort({ updatedAt: -1 })
			.limit(READ_LIMIT)
			.select("attachments body tags")
			.lean<ReadPost[]>();
		return posts.map((post) => ({
			alts: (post.attachments ?? []).map((photo) => photo.alt ?? ""),
			body: post.body ?? "",
			id: post._id.toString(),
			tags: [...(post.tags ?? [])],
		}));
	},

	async checksOf(ids) {
		const { PostCheck } = await import("@updatenight/db");
		const checks = await PostCheck.find({ postId: { $in: ids } })
			.select("postId result textHash tries")
			.lean<
				Pick<PostCheckRecord, "postId" | "result" | "textHash" | "tries">[]
			>();
		return checks.map(({ postId, result, textHash, tries }) => ({
			postId,
			result,
			textHash,
			tries: tries ?? 0,
		}));
	},

	async save({ postId, ...check }) {
		const { PostCheck } = await import("@updatenight/db");
		await PostCheck.updateOne({ postId }, { $set: check }, { upsert: true });
	},

	async hold(post, verdict) {
		const { Report } = await import("@updatenight/db");
		const target = {
			reporterId: AUTO_CHECK_REPORTER,
			targetId: post.id,
			targetType: "post",
		};
		// The report first: a post is never hidden without a row in the review.
		await Report.updateOne(
			target,
			{
				$set: {
					note: verdict.why || "Held by the automatic check.",
					postId: post.id,
					reason: verdict.reason,
					status: "open",
				},
				$unset: { resolvedAt: "", resolvedBy: "" },
			},
			{ upsert: true }
		);
		if (await hidePost(post.id, { body: post.body, deletedAt: null })) {
			return true;
		}
		await Report.updateOne(target, {
			$set: { resolvedAt: new Date(), status: "dismissed" },
		});
		return false;
	},
};
