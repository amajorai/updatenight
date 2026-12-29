import { isObjectId } from "@updatenight/db/object-id";
import type { PostActivity, PostInsights } from "@updatenight/types";
import { connectedDb } from "./connected-db.ts";
import { chartSpan, metricOf, totalsOverTime } from "./insight-math.ts";

/**
 * The insights of one post, for its author: its views, viewers, profile
 * visits and follows against their usual post, and who liked it. The usual
 * post is the middle of their earlier posts at the age this post has now.
 */

/** The usual post is made of at most this many earlier posts. */
const TYPICAL_POSTS = 20;
const HOUR_MS = 3_600_000;
/** Single views are kept this long, so older posts have only totals. */
const VIEWS_KEPT_MS = 90 * 24 * HOUR_MS;
/** How many likers one page of the activity lists. */
export const ACTIVITY_PAGE_SIZE = 30;

/** A post whose insights its author may read. */
export interface InsightsPost {
	_id: unknown;
	authorId: string;
	createdAt: Date;
	likedBy?: string[];
	type: string;
	uniqueViewCount?: number;
	viewCount?: number;
}

/** What was counted for one post, up to the age of the newest. */
export interface PostCounts {
	follows: number;
	/** False when the post is from before visits were counted. */
	hasVisits: boolean;
	profileVisits: number;
	viewers: number;
	views: Map<number, number>;
}

export const NO_COUNTS: PostCounts = {
	follows: 0,
	hasVisits: false,
	profileVisits: 0,
	viewers: 0,
	views: new Map(),
};

/** A post that is not deleted, by id; null when there is none. */
export async function findInsightsPost(
	id: string
): Promise<InsightsPost | null> {
	if (!isObjectId(id)) {
		return null;
	}
	const { CommunityPost } = await connectedDb();
	return (await CommunityPost.findOne({ _id: id, deletedAt: null })
		.select("authorId createdAt likedBy type uniqueViewCount viewCount")
		.lean()) as InsightsPost | null;
}

const sum = (counts: Map<number, number>) =>
	[...counts.values()].reduce((total, value) => total + value, 0);

/** The insights, from the counts of the post and of the earlier ones. */
export function insightsOf({
	countedFrom,
	earlier,
	now,
	own,
	post,
}: {
	/** When views began to be kept, null while there is none. */
	countedFrom: number | null;
	/** Earlier posts whose every view is still kept. */
	earlier: PostCounts[];
	now: number;
	own: PostCounts;
	post: InsightsPost;
}): PostInsights {
	const start = post.createdAt.getTime();
	const ageMs = Math.max(0, now - start);
	const kept = ageMs <= VIEWS_KEPT_MS;
	// A post from before counting began, or with views gone, has a number but
	// no fair comparison.
	const fair = kept && countedFrom !== null && start >= countedFrom;
	const others = fair ? earlier : [];
	const visited = own.hasVisits
		? others.filter((counts) => counts.hasVisits)
		: [];
	const series = kept
		? totalsOverTime({
				ageMs,
				countedFromMs: Math.max(0, (countedFrom ?? start) - start),
				earlier: others.map((counts) => counts.views),
				own: own.views,
			})
		: [];
	return {
		bucketHours: chartSpan(ageMs).bucketHours,
		id: String(post._id),
		metrics: {
			follows: metricOf(
				own.follows,
				visited.map((counts) => counts.follows)
			),
			profileVisits: metricOf(
				own.profileVisits,
				visited.map((counts) => counts.profileVisits)
			),
			viewers: metricOf(
				post.uniqueViewCount ?? 0,
				others.map((counts) => counts.viewers)
			),
			views: metricOf(
				post.viewCount ?? 0,
				others.map((counts) => sum(counts.views))
			),
		},
		series,
		typicalOf: series.some((point) => point.typical !== null)
			? others.length
			: 0,
	};
}

interface CountRow {
	_id: { at: number; bucket: number };
	count: number;
}

type DatedPost = Pick<InsightsPost, "_id" | "createdAt">;

/** The counts of each post up to `ageMs` after it was posted, in order. */
async function countsOf(
	posts: DatedPost[],
	ageMs: number,
	visitsFrom: number | null
): Promise<PostCounts[]> {
	const { ContentView } = await connectedDb();
	const { PostVisit } = await import("@updatenight/db/models/post-visit.model");
	const ids = posts.map((post) => post._id);
	const starts = posts.map((post) => post.createdAt);
	const { bucketHours, buckets } = chartSpan(ageMs);
	/** Which post a row is of (`at`), and how old that post was then. */
	const aged = (id: string, time: string) => [
		{ $set: { at: { $indexOfArray: [ids, id] } } },
		{
			$set: { age: { $subtract: [time, { $arrayElemAt: [starts, "$at"] }] } },
		},
	];
	const [views, visits] = await Promise.all([
		ContentView.aggregate([
			{ $match: { kind: "post", targetId: { $in: ids } } },
			...aged("$targetId", "$createdAt"),
			{ $match: { age: { $gte: 0, $lte: ageMs } } },
			{
				$facet: {
					viewers: [
						{
							$group: {
								_id: { at: "$at", who: { $ifNull: ["$ipHash", "$_id"] } },
							},
						},
						{ $group: { _id: "$_id.at", count: { $sum: 1 } } },
					],
					views: [
						{
							$group: {
								_id: {
									at: "$at",
									bucket: {
										$floor: { $divide: ["$age", bucketHours * HOUR_MS] },
									},
								},
								count: { $sum: 1 },
							},
						},
					],
				},
			},
		]) as Promise<
			{ viewers: { _id: number; count: number }[]; views: CountRow[] }[]
		>,
		PostVisit.aggregate([
			{ $match: { postId: { $in: ids } } },
			...aged("$postId", "$hour"),
			{ $match: { age: { $lte: ageMs } } },
			{
				$group: {
					_id: { at: "$at", kind: "$kind" },
					count: { $sum: "$count" },
				},
			},
		]) as Promise<{ _id: { at: number; kind: string }; count: number }[]>,
	]);
	const result = posts.map(
		(post): PostCounts => ({
			...NO_COUNTS,
			hasVisits: visitsFrom !== null && post.createdAt.getTime() >= visitsFrom,
			views: new Map(),
		})
	);
	for (const { _id, count } of views[0]?.viewers ?? []) {
		const counts = result[_id];
		if (counts) {
			counts.viewers = count;
		}
	}
	for (const { _id, count } of views[0]?.views ?? []) {
		// A view at the very end of the span belongs to its last step.
		const bucket = Math.min(_id.bucket, buckets - 1);
		const counts = result[_id.at];
		counts?.views.set(bucket, (counts.views.get(bucket) ?? 0) + count);
	}
	for (const { _id, count } of visits) {
		const counts = result[_id.at];
		if (counts) {
			counts[_id.kind === "follow" ? "follows" : "profileVisits"] = count;
		}
	}
	return result;
}

/** When the first post view and the first visit that are kept were counted. */
async function countingSince() {
	const { ContentView } = await connectedDb();
	const { PostVisit } = await import("@updatenight/db/models/post-visit.model");
	const [view, visit] = (await Promise.all([
		ContentView.findOne({ kind: "post" })
			.sort({ createdAt: 1 })
			.select("createdAt")
			.lean(),
		PostVisit.findOne().sort({ hour: 1 }).select("hour").lean(),
	])) as unknown as [{ createdAt: Date } | null, { hour: Date } | null];
	return {
		views: view ? view.createdAt.getTime() : null,
		visits: visit ? visit.hour.getTime() : null,
	};
}

/** The insights of one post now. */
export async function loadPostInsights(
	post: InsightsPost,
	now: number = Date.now()
): Promise<PostInsights> {
	const { CommunityPost } = await connectedDb();
	const since = await countingSince();
	const earlier =
		since.views === null
			? []
			: ((await CommunityPost.find({
					authorId: post.authorId,
					createdAt: {
						$gte: new Date(Math.max(since.views, now - VIEWS_KEPT_MS)),
						$lt: post.createdAt,
					},
					deletedAt: null,
					status: "published",
					// A reply is compared with replies, a post with posts.
					type: post.type === "reply" ? "reply" : { $ne: "reply" },
				})
					.sort({ createdAt: -1 })
					.limit(TYPICAL_POSTS)
					.select("createdAt")
					.lean()) as unknown as DatedPost[]);
	const ageMs = Math.max(0, now - post.createdAt.getTime());
	const [own = NO_COUNTS, ...others] = await countsOf(
		[post, ...earlier],
		ageMs,
		since.visits
	);
	return insightsOf({
		countedFrom: since.views,
		earlier: others,
		now,
		own,
		post,
	});
}

/** The public profile of someone who liked the post. */
export interface LikerProfile {
	displayName: string;
	handle: string;
	headline?: string;
	userId: string;
}

/**
 * One page of the likers with a public profile, the newest like first. The
 * rest are only counted: their names are not public.
 */
export function likersPage(
	likedBy: string[],
	profiles: LikerProfile[],
	page: number
): { hidden: number; likers: LikerProfile[]; likes: number; total: number } {
	const byUser = new Map(profiles.map((profile) => [profile.userId, profile]));
	const ids = [...new Set(likedBy)].reverse();
	const known = ids.flatMap((id) => byUser.get(id) ?? []);
	const from = (Math.max(1, page) - 1) * ACTIVITY_PAGE_SIZE;
	return {
		hidden: ids.length - known.length,
		likers: known.slice(from, from + ACTIVITY_PAGE_SIZE),
		likes: ids.length,
		total: known.length,
	};
}

/** Who liked the post, as its author sees it. */
export async function loadPostActivity(
	post: InsightsPost,
	viewerId: string,
	page = 1
): Promise<PostActivity> {
	const { BuilderProfile, Follow } = await connectedDb();
	const likedBy = post.likedBy ?? [];
	const profiles = (await BuilderProfile.find({
		isPublic: true,
		userId: { $in: likedBy },
	})
		.select("displayName handle headline userId")
		.lean()) as unknown as LikerProfile[];
	const { hidden, likers, likes, total } = likersPage(likedBy, profiles, page);
	const follows = (await Follow.find({
		followerId: viewerId,
		targetId: { $in: likers.map((liker) => liker.userId) },
		targetKind: "person",
	})
		.select("targetId")
		.lean()) as unknown as { targetId: string }[];
	const followed = new Set(follows.map((follow) => follow.targetId));
	return {
		hidden,
		items: likers.map((liker) => ({
			followed: followed.has(liker.userId),
			handle: liker.handle,
			name: liker.displayName,
			own: liker.userId === viewerId,
			summary: liker.headline ?? "",
		})),
		likes,
		limit: ACTIVITY_PAGE_SIZE,
		page,
		total,
		views: Number(post.viewCount ?? 0),
	};
}
