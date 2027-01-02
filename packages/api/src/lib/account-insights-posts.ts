import type {
	InsightPost,
	InsightPostPage,
	InsightPostSort,
	InsightPostType,
} from "@updatenight/types/account-insights";
import type { PipelineStage } from "mongoose";
import { connectedDb } from "./connected-db.ts";
import { escapeRegex } from "./keyword-search.ts";
import { titleOfPost } from "./view-stats.ts";

/** The own posts beside the overview of Insights, a page at a time. */

export const INSIGHT_POSTS_LIMIT = 20;

export interface InsightPostQuery {
	page: number;
	q: string;
	sort: InsightPostSort;
	type: InsightPostType;
}

interface PostRow {
	_id: unknown;
	article?: { title?: string };
	authorName?: string;
	body?: string;
	createdAt: Date;
	likes: number;
	replyCount?: number;
	viewCount?: number;
}

/** The filter of one person's open posts or replies that hold these words. */
export const ownPostsFilter = (
	userId: string,
	{ q, type }: Pick<InsightPostQuery, "q" | "type">
) => ({
	authorId: userId,
	deletedAt: null,
	status: "published",
	type: type === "replies" ? "reply" : { $ne: "reply" },
	...(q ? { body: { $options: "i", $regex: escapeRegex(q) } } : {}),
});

/** How many members shared each post; shares are kept for 180 days. */
async function sharesOf(ids: string[], ownerId: string) {
	const { FeedSignal } = await connectedDb();
	const rows = (await FeedSignal.aggregate([
		{
			$match: {
				action: "share",
				targetId: { $in: ids },
				targetType: "post",
				userId: { $ne: ownerId },
			},
		},
		{ $group: { _id: { targetId: "$targetId", userId: "$userId" } } },
		{ $group: { _id: "$_id.targetId", count: { $sum: 1 } } },
	])) as { _id: string; count: number }[];
	return new Map(rows.map((row) => [row._id, row.count]));
}

export async function loadInsightPosts(
	userId: string,
	query: InsightPostQuery
): Promise<InsightPostPage> {
	const { CommunityPost } = await connectedDb();
	const filter = ownPostsFilter(userId, query);
	const [rows, total] = await Promise.all([
		CommunityPost.aggregate([
			{ $match: filter },
			{
				$sort:
					query.sort === "views"
						? { viewCount: -1, _id: -1 }
						: { createdAt: -1, _id: -1 },
			},
			{ $skip: (query.page - 1) * INSIGHT_POSTS_LIMIT },
			{ $limit: INSIGHT_POSTS_LIMIT },
			{
				$project: {
					"article.title": 1,
					authorName: 1,
					body: 1,
					createdAt: 1,
					likes: { $size: { $ifNull: ["$likedBy", []] } },
					replyCount: 1,
					viewCount: 1,
				},
			},
		] as PipelineStage[]) as unknown as Promise<PostRow[]>,
		CommunityPost.countDocuments(filter),
	]);
	const shares = await sharesOf(
		rows.map((row) => String(row._id)),
		userId
	);
	return {
		items: rows.map((row): InsightPost => {
			const id = String(row._id);
			return {
				createdAt: row.createdAt.toISOString(),
				id,
				likes: row.likes,
				replies: row.replyCount ?? 0,
				shares: shares.get(id) ?? 0,
				title: titleOfPost(row),
				views: row.viewCount ?? 0,
			};
		}),
		limit: INSIGHT_POSTS_LIMIT,
		page: query.page,
		total,
	};
}
