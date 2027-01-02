import { zValidator } from "@hono/zod-validator";
import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { type Context, Hono } from "hono";
import { askedLike, likeUpdate } from "../lib/asked-like.ts";
import { removePostedDraft } from "../lib/community-drafts.ts";
import {
	createCommunityPost,
	deleteOwnPost,
	PostWriteError,
} from "../lib/community-posts.ts";
import {
	answersPage,
	isPrivateTo,
	topRepliesOf,
} from "../lib/community-reply-groups.ts";
import {
	answersQuerySchema,
	feedQuerySchema,
	newPostsQuerySchema,
	threadQuerySchema,
} from "../lib/community-schemas.ts";
import {
	loadPostThread,
	OPEN_POST,
	postRepliesFilter,
	repliesPage,
	THREAD_STARTS,
} from "../lib/community-threads.ts";
import { noteFreshLike } from "../lib/insight-visits.ts";
import { forgetLiveCounts } from "../lib/live-counts-cache.ts";
import { NEW_POSTS_MAX_AGE, newPostsSince } from "../lib/new-posts.ts";
import { pageSkip } from "../lib/paged-find.ts";
import { sentPostInputSchema } from "../lib/post-sending.ts";
import { notReported, reportedPostIds } from "../lib/reported-posts.ts";
import { queueCrossPosts } from "../lib/social-links/queue.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicPost } from "./community-public-shapes.ts";
import { LISTED } from "./community-visibility.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";
import { contentViewHandler } from "./content-view-route.ts";

// Feed routes: posts, replies (which are posts) and likes. Mounted at "/" by
// community.ts. The feed lists only the posts that start threads; replies
// live on their thread's page and on their author's profile.
const community = new Hono<AppEnv>();

/** Whether the viewer may read the replies under the post. */
async function mayOpen(postId: string, viewerId?: string): Promise<boolean> {
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOne({ _id: postId, ...OPEN_POST })
		.select("authorId ownerPublic type")
		.lean<Pick<
			CommunityPostRecord,
			"authorId" | "ownerPublic" | "type"
		> | null>();
	return Boolean(post && !isPrivateTo(post, viewerId));
}

community.get("/feed", zValidator("query", feedQuerySchema), async (c) => {
	const { limit, page, since, sort, until } = c.req.valid("query");
	const { CommunityPost } = await import("@updatenight/db");
	const skip = pageSkip({ limit, page });
	const viewer = c.get("user");
	// A post the viewer reported does not come back to them.
	const hiddenIds = await reportedPostIds(viewer?.id);
	const filter = {
		...LISTED,
		...THREAD_STARTS,
		...notReported(hiddenIds),
		...(since || until
			? {
					createdAt: {
						...(since ? { $gt: since } : {}),
						...(until ? { $lte: until } : {}),
					},
				}
			: {}),
	};
	const [posts, total] = await Promise.all([
		sort === "trending"
			? CommunityPost.aggregate<CommunityPostRecord>([
					{ $match: filter },
					{
						$addFields: {
							engagement: {
								$add: [{ $size: "$likedBy" }, { $ifNull: ["$replyCount", 0] }],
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
	// Each row comes with the one reply the feed shows under it, so nothing
	// pops in after the row has drawn.
	const tops = await topRepliesOf(posts, hiddenIds, viewer?.id);
	return c.json({
		items: posts.map((post) => ({
			...publicPost(post, viewer?.id),
			topReply: tops.get(post._id.toString()) ?? null,
		})),
		limit,
		page,
		total,
	});
});

// How many feed posts were written after `since`, with a few of their
// authors, for the new posts pill. Readers poll it, so it is one capped
// count, reused for a few seconds on the server and in the browser.
community.get(
	"/feed/new",
	zValidator("query", newPostsQuerySchema),
	async (c) => {
		const viewer = c.get("user");
		const answer = await newPostsSince(
			c.req.valid("query").since,
			await reportedPostIds(viewer?.id)
		);
		c.header(
			"Cache-Control",
			`${viewer ? "private" : "public"}, max-age=${NEW_POSTS_MAX_AGE}`
		);
		return c.json(answer);
	}
);

/** Whether the draft a post was written from, if any, is gone after it. */
async function postedDraftGone(
	userId: string,
	draftKey: string | undefined
): Promise<boolean> {
	return draftKey === undefined || (await removePostedDraft(userId, draftKey));
}

/** The answer to a new post that the rules refuse. */
function refusedPost(c: Context<AppEnv>, error: PostWriteError) {
	if (error.reason === "too_many_writes") {
		return c.json(TOO_MANY_WRITES, 429);
	}
	if (error.reason === "photo_not_found") {
		return c.json({ error: error.message }, 400);
	}
	return c.json(
		{ error: error.message },
		error.reason === "no_profile" ? 409 : 404
	);
}

// A new post, or a reply: a post that names the post (`replyToId`) or the
// news story or catalog entry (`target`) it answers.
community.post(
	"/feed",
	requireUserMiddleware(),
	zValidator("json", sentPostInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}

		try {
			const { crossPostTo, draftKey, ...input } = c.req.valid("json");
			const { repeated, ...created } = await createCommunityPost(
				user.id,
				input
			);
			if (repeated) {
				// The first try did the rest; only its draft may still be there.
				const gone = await postedDraftGone(user.id, draftKey);
				return c.json({ ...created, ...(!gone && { draftKept: true }) }, 200);
			}
			if (input.target) {
				forgetLiveCounts(`${input.target.itemType}:${input.target.itemId}`);
			} else if (input.replyToId) {
				forgetLiveCounts(`post:${input.replyToId}`);
			}
			// Only a post that went through takes its draft with it.
			const removed = await postedDraftGone(user.id, draftKey);
			// Never fails the post, which is up already.
			const copies =
				crossPostTo && !(input.replyToId || input.target)
					? await queueCrossPosts(user.id, created.id, crossPostTo)
					: {};
			return c.json(
				{ ...created, ...copies, ...(!removed && { draftKept: true }) },
				201
			);
		} catch (error) {
			if (!(error instanceof PostWriteError)) {
				throw error;
			}
			return refusedPost(c, error);
		}
	}
);

// Likes a post or a reply, or takes the like back.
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
	const open = { _id: postId, ...OPEN_POST, deletedAt: null };
	const post = await CommunityPost.findOne(open)
		.select("authorId likedBy ownerPublic type")
		.lean<Pick<
			CommunityPostRecord,
			"authorId" | "likedBy" | "ownerPublic" | "type"
		> | null>();
	if (!post || isPrivateTo(post, user.id)) {
		return c.json({ error: "Post not found." }, 404);
	}
	if (await overWriteBudget("like", user.id)) {
		return c.json(TOO_MANY_WRITES, 429);
	}

	const wasLiked = post.likedBy.includes(user.id);
	const liked = (await askedLike(c)) ?? !wasLiked;
	const updated = await CommunityPost.findOneAndUpdate(
		open,
		likeUpdate(liked, user.id),
		{ new: true }
	)
		.select("likedBy")
		.lean<Pick<CommunityPostRecord, "likedBy"> | null>();
	forgetLiveCounts(`post:${postId}`);
	if (liked && !wasLiked) {
		noteFreshLike({ postId, userId: user.id });
	}
	return c.json({
		liked,
		likeCount: updated?.likedBy.length ?? 0,
	});
});

// A post's own page: the posts above it, the post, and the first page of its
// direct replies, Top or newest first, each with its first answers.
community.get(
	"/posts/:postId",
	zValidator("query", threadQuerySchema),
	async (c) => {
		const thread = await loadPostThread(
			c.req.param("postId"),
			c.req.valid("query"),
			c.get("user")?.id
		);
		if (!thread) {
			return c.json({ error: "Post not found." }, 404);
		}
		return c.json(thread);
	}
);

// One open of a post's page, for its view count.
community.post("/posts/:postId/view", contentViewHandler("post", "postId"));

// More direct replies of a post, or the rest of the answers to a reply.
community.get(
	"/posts/:postId/replies",
	zValidator("query", threadQuerySchema),
	async (c) => {
		const postId = c.req.param("postId");
		if (!isObjectId(postId)) {
			return c.json({ error: "Invalid post ID." }, 400);
		}
		if (!(await mayOpen(postId, c.get("user")?.id))) {
			return c.json({ error: "Post not found." }, 404);
		}
		return c.json(
			await repliesPage(
				postRepliesFilter(postId),
				c.req.valid("query"),
				c.get("user")?.id
			)
		);
	}
);

// More of the answers under one reply, at any depth, oldest first: what
// "View more replies" opens in place under the reply.
community.get(
	"/posts/:postId/answers",
	zValidator("query", answersQuerySchema),
	async (c) => {
		const postId = c.req.param("postId");
		if (!isObjectId(postId)) {
			return c.json({ error: "Invalid post ID." }, 400);
		}
		if (!(await mayOpen(postId, c.get("user")?.id))) {
			return c.json({ error: "Post not found." }, 404);
		}
		return c.json(
			await answersPage(postId, c.req.valid("query"), c.get("user")?.id)
		);
	}
);

// Deletes one of the viewer's own posts or replies.
community.delete("/posts/:postId", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const deleted = await deleteOwnPost(user.id, c.req.param("postId"));
	if (!deleted) {
		return c.json({ error: "Post not found." }, 404);
	}
	return c.json({ deleted: true });
});

export { community as communityFeedRoutes };
