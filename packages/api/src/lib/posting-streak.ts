import type { PostingStreak } from "@updatenight/types";
import { dayString, todayNumber } from "./usage-schemas.ts";
import { usageStreaks } from "./usage-stats.ts";

/** The newest posts a streak is worked out from, so one read stays bounded. */
const STREAK_POSTS = 10_000;

/**
 * The run of UTC days in a row with a post among the posts `filter` matches,
 * and the longest one. Read from the posts each time, so old posts count and
 * a deleted or hidden post stops counting at once. The current run lasts
 * until the end of the day after its last post.
 */
export async function postingStreak(
	filter: Record<string, unknown> & { authorId: string }
): Promise<PostingStreak> {
	const { CommunityPost } = await import("@updatenight/db");
	const rows = await CommunityPost.aggregate<{ _id: string | null }>([
		{ $match: filter },
		{ $sort: { createdAt: -1 } },
		{ $limit: STREAK_POSTS },
		{
			$group: {
				_id: { $dateToString: { date: "$createdAt", format: "%Y-%m-%d" } },
			},
		},
	]);
	const days = rows.flatMap((row) => (row._id ? [row._id] : []));
	const today = todayNumber();
	return {
		...usageStreaks(days, today),
		postedToday: days.includes(dayString(today)),
	};
}
