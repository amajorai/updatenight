import { zValidator } from "@hono/zod-validator";
import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { createCommunityPost, PostWriteError } from "../lib/community-posts.ts";
import {
	commentInputSchema,
	feedQuerySchema,
	MAX_COMMENTS_PER_POST,
	postInputSchema,
} from "../lib/community-schemas.ts";
import { pageSkip } from "../lib/paged-find.ts";
import { notReported, reportedPostIds } from "../lib/reported-posts.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicComment, publicPost } from "./community-public-shapes.ts";
import { LISTED, publicProfileOf } from "./community-visibility.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Feed routes: posts, likes and replies. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

community.get("/feed", zValidator("query", feedQuerySchema), async (c) => {
	const { limit, page, sort } = c.req.valid("query");
	const { CommunityPost } = await import("@updatenight/db");
	const skip = pageSkip({ limit, page });
	const viewer = c.get("user");
	// A post the viewer reported does not come back to them.
	const filter = {
		...LISTED,
		...notReported(await reportedPostIds(viewer?.id)),
	};
	const [posts, total] = await Promise.all([
		sort === "trending"
			? CommunityPost.aggregate<CommunityPostRecord>([
					{ $match: filter },
					{
						$addFields: {
							engagement: {
								$add: [{ $size: "$likedBy" }, { $size: "$comments" }],
							},
						},
					},
					{ $sort: { engagement: -1, createdAt: -1 } },
					{ $skip: skip },
					{ $limit: limit },
				])
			: CommunityPost.find(filter)
					.sort({ createdAt: -1 })
					.skip(skip)
					.limit(limit)
					.lean<CommunityPostRecord[]>(),
		CommunityPost.countDocuments(filter),
	]);
	return c.json({
		items: posts.map((post) => publicPost(post, viewer?.id)),
		limit,
		page,
		total,
	});
});

community.post(
	"/feed",
	requireUserMiddleware(),
	zValidator("json", postInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}

		try {
			return c.json(
				await createCommunityPost(user.id, c.req.valid("json")),
				201
			);
		} catch (error) {
			if (!(error instanceof PostWriteError)) {
				throw error;
			}
			if (error.reason === "too_many_writes") {
				return c.json(TOO_MANY_WRITES, 429);
			}
			return c.json(
				{ error: error.message },
				error.reason === "no_profile" ? 409 : 404
			);
		}
	}
);

community.post("/feed/:postId/like", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const postId = c.req.param("postId");
	if (!isObjectId(postId)) {
		return c.json({ error: "Invalid post ID." }, 400);
	}

	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOne({
		_id: postId,
		...LISTED,
	})
		.select("likedBy")
		.lean<Pick<CommunityPostRecord, "likedBy"> | null>();
	if (!post) {
		return c.json({ error: "Post not found." }, 404);
	}

	const wasLiked = post.likedBy.includes(user.id);
	const update = wasLiked
		? { $pull: { likedBy: user.id } }
		: { $addToSet: { likedBy: user.id } };
	const updated = await CommunityPost.findByIdAndUpdate(postId, update, {
		new: true,
	})
		.select("likedBy")
		.lean<Pick<CommunityPostRecord, "likedBy"> | null>();
	return c.json({
		liked: !wasLiked,
		likeCount: updated?.likedBy.length ?? 0,
	});
});

// Every reply of a post, oldest first, so the thread view can group answers
// under the reply they answer. The feed itself carries only the last five.
community.get("/feed/:postId/comments", async (c) => {
	const postId = c.req.param("postId");
	if (!isObjectId(postId)) {
		return c.json({ error: "Invalid post ID." }, 400);
	}
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOne({ _id: postId, ...LISTED })
		.select("authorId comments")
		.lean<Pick<CommunityPostRecord, "authorId" | "comments"> | null>();
	if (!post) {
		return c.json({ error: "Post not found." }, 404);
	}
	const viewerId = c.get("user")?.id;
	return c.json({
		commentCount: post.comments.length,
		items: post.comments.map((comment) =>
			publicComment(comment, post.authorId, viewerId)
		),
	});
});

community.post(
	"/feed/:postId/comments",
	requireUserMiddleware(),
	zValidator("json", commentInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const postId = c.req.param("postId");
		if (!isObjectId(postId)) {
			return c.json({ error: "Invalid post ID." }, 400);
		}

		const { CommunityPost } = await import("@updatenight/db");
		const profile = await publicProfileOf(user.id);
		if (!profile) {
			return c.json({ error: "Create a public profile before replying." }, 409);
		}
		if (await overWriteBudget("comment", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		const { body, parentId } = c.req.valid("json");
		const openPost = { _id: postId, ...LISTED };
		let threadId: string | undefined;
		if (parentId) {
			// An answer to an answer joins the first reply's thread, so threads
			// stay one level deep.
			const parent = await CommunityPost.findOne({
				...openPost,
				"comments._id": parentId,
			})
				.select({ "comments.$": 1 })
				.lean<Pick<CommunityPostRecord, "comments"> | null>();
			const answered = parent?.comments[0];
			if (!answered) {
				return c.json({ error: "Reply not found." }, 404);
			}
			threadId = answered.parentId ?? answered._id.toString();
		}

		// The cap is part of the write itself, so racing replies cannot pass it.
		const updated = await CommunityPost.findOneAndUpdate(
			{
				...openPost,
				[`comments.${MAX_COMMENTS_PER_POST - 1}`]: { $exists: false },
			},
			{
				$push: {
					comments: {
						authorId: user.id,
						authorHandle: profile.handle,
						authorName: profile.displayName,
						body,
						...(threadId ? { parentId: threadId } : {}),
					},
				},
			},
			{ new: true }
		)
			.select("authorId comments")
			.lean<Pick<CommunityPostRecord, "authorId" | "comments"> | null>();
		if (!updated) {
			if (await CommunityPost.exists(openPost)) {
				return c.json({ error: "This post has reached its reply limit." }, 409);
			}
			return c.json({ error: "Post not found." }, 404);
		}
		const comment = updated.comments.at(-1);
		if (!comment) {
			return c.json({ error: "Could not save reply." }, 500);
		}
		return c.json(
			{
				commentCount: updated.comments.length,
				comment: publicComment(comment, updated.authorId, user.id),
			},
			201
		);
	}
);

community.post(
	"/feed/:postId/comments/:commentId/like",
	requireUserMiddleware(),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const postId = c.req.param("postId");
		const commentId = c.req.param("commentId");
		if (!(isObjectId(postId) && isObjectId(commentId))) {
			return c.json({ error: "Invalid reply ID." }, 400);
		}
		if (await overWriteBudget("like", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		const { CommunityPost } = await import("@updatenight/db");
		const openReply = { _id: postId, ...LISTED, "comments._id": commentId };
		const post = await CommunityPost.findOne(openReply)
			.select({ authorId: 1, "comments.$": 1 })
			.lean<Pick<CommunityPostRecord, "authorId" | "comments"> | null>();
		const reply = post?.comments[0];
		if (!(post && reply)) {
			return c.json({ error: "Reply not found." }, 404);
		}

		const wasLiked = (reply.likedBy ?? []).includes(user.id);
		const update = wasLiked
			? { $pull: { "comments.$.likedBy": user.id } }
			: { $addToSet: { "comments.$.likedBy": user.id } };
		await CommunityPost.updateOne(openReply, update);
		// MongoDB cannot return the new document with a positional projection,
		// so the reply is read back after the write.
		const updated = await CommunityPost.findOne(openReply)
			.select({ "comments.$": 1 })
			.lean<Pick<CommunityPostRecord, "comments"> | null>();
		const likedBy = updated?.comments[0]?.likedBy ?? [];
		return c.json({
			authorLiked: likedBy.includes(post.authorId),
			liked: likedBy.includes(user.id),
			likeCount: likedBy.length,
		});
	}
);

export { community as communityFeedRoutes };
