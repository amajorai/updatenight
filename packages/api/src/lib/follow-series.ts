import type { FollowStatsDay } from "@updatenight/types";

/** The follows and unfollows of one target on one day, as FollowDay keeps them. */
export interface StoredFollowDay {
	day: string;
	follows?: number;
	unfollows?: number;
}

/** The views of one day, as the view stats count them. */
export interface ViewDay {
	date: string;
	uniqueViewers: number;
	views: number;
}

/**
 * The days of the range a chart shows: from the first day with a follow or
 * a view on, never before it, so no day from before tracking shows. None
 * while there is nothing to show.
 */
export function chartDates(
	dates: readonly string[],
	trackedSince: string | null
): string[] {
	if (!trackedSince) {
		return [];
	}
	return dates.filter((date) => date >= trackedSince);
}

/** The earlier of two days, either of which may be missing. */
export function earliestDay(
	a: string | null | undefined,
	b: string | null | undefined
): string | null {
	if (a && b) {
		return a < b ? a : b;
	}
	return a || b || null;
}

/**
 * The chart days with the follower count at the end of each. Only today's
 * count is known for sure (`followersNow`, the last of `dates`); earlier
 * days are worked back from the follows and unfollows stored per day, never
 * below zero.
 */
export function followStatsDays(
	dates: readonly string[],
	stored: readonly StoredFollowDay[],
	views: readonly ViewDay[],
	followersNow: number
): FollowStatsDay[] {
	const follows = new Map(stored.map((row) => [row.day, row]));
	const viewsOn = new Map(views.map((row) => [row.date, row]));
	const days: FollowStatsDay[] = [];
	let followers = followersNow;
	for (const date of dates.toReversed()) {
		const row = follows.get(date);
		const gained = row?.follows ?? 0;
		const lost = row?.unfollows ?? 0;
		const seen = viewsOn.get(date);
		days.push({
			date,
			followers: Math.max(0, followers),
			gained,
			lost,
			uniqueViewers: seen?.uniqueViewers ?? 0,
			views: seen?.views ?? 0,
		});
		followers -= gained - lost;
	}
	return days.toReversed();
}

/** The new follows and unfollows over the chart days. */
export function followChanges(days: readonly FollowStatsDay[]) {
	return days.reduce(
		(sum, day) => ({
			gained: sum.gained + day.gained,
			lost: sum.lost + day.lost,
		}),
		{ gained: 0, lost: 0 }
	);
}
