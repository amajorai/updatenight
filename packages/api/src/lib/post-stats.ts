import type { FollowStatsRange, PostStats } from "@updatenight/types";
import { connectedDb } from "./connected-db.ts";
import { chartDates } from "./follow-series.ts";
import {
	firstViewDay,
	STATS_TIME_ZONE,
	statsWindow,
	titleOfPost,
	viewStats,
} from "./view-stats.ts";

/**
 * The stats of one post, for its author: the views of its page per day,
 * from the same counters as their whole stats page (view-stats.ts).
 */

const OBJECT_ID = /^[a-f\d]{24}$/i;

/** A post whose stats its author may read. */
export interface StatsPost {
	_id: unknown;
	article?: { title?: string };
	authorHandle: string;
	authorId: string;
	authorName: string;
	body: string;
	viewCount?: number;
}

/** A post that is not deleted, by id; null when there is none. */
export async function findStatsPost(id: string): Promise<StatsPost | null> {
	if (!OBJECT_ID.test(id)) {
		return null;
	}
	const { CommunityPost } = await connectedDb();
	return (await CommunityPost.findOne({ _id: id, deletedAt: null })
		.select("article.title authorId authorHandle authorName body viewCount")
		.lean()) as StatsPost | null;
}

/**
 * The views of one post over the last `days` days, up to today. The chart
 * days start at the first day with a view, never before.
 */
export async function loadPostStats(
	post: StatsPost,
	days: FollowStatsRange,
	now: number = Date.now()
): Promise<PostStats> {
	const scope = { entry: [], news: [], post: [post._id] };
	const { dates } = statsWindow(days, now);
	const [views, firstView] = await Promise.all([
		viewStats(days, now, scope),
		firstViewDay(scope, now),
	]);
	const perDay = new Map(views.daily.map((day) => [day.date, day]));
	const id = String(post._id);
	return {
		daily: chartDates(dates, firstView).map((date) => ({
			date,
			uniqueViewers: perDay.get(date)?.uniqueViewers ?? 0,
			views: perDay.get(date)?.views ?? 0,
		})),
		days,
		handle: post.authorHandle,
		id,
		path: `/posts/${id}`,
		timeZone: STATS_TIME_ZONE,
		title: titleOfPost(post),
		totals: {
			allTimeViews: Number(post.viewCount ?? 0),
			uniqueViewers: views.totals.uniqueViewers,
			views: views.totals.views,
		},
	};
}
