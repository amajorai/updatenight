/**
 * Follows: people follow builders and publishers, and the owners of a
 * profile or a publisher see their followers and views over time. One place
 * for these shapes; the API, the database models and the web app read them
 * from here.
 */

/** What can be followed: a builder profile or a publisher (brand). */
export const FOLLOW_TARGET_KINDS = ["person", "publisher"] as const;

export type FollowTargetKind = (typeof FOLLOW_TARGET_KINDS)[number];

/** The ranges of the stats pages, in days. Views are kept for 90 days. */
export const FOLLOW_STATS_RANGES = [7, 30, 90] as const;

export type FollowStatsRange = (typeof FOLLOW_STATS_RANGES)[number];

/** A person's or publisher's follow numbers, as the viewer sees them. */
export interface FollowState {
	/** The viewer follows it. False for a visitor. */
	followed: boolean;
	followers: number;
	/** How many people and publishers this person follows; null for a publisher. */
	following: number | null;
	/** It is the viewer's own profile, or a publisher of their team. */
	own: boolean;
}

/** One row of a followers or following list. */
export interface FollowListItem {
	/** The handle of a person, the slug of a publisher. */
	key: string;
	kind: FollowTargetKind;
	logo?: string;
	name: string;
	/** When the follow started. */
	since: string;
	/** Headline of a person, description of a publisher. */
	summary: string;
}

/** A page of a followers or following list. */
export interface FollowListResult {
	/**
	 * Followers without a public profile: counted, never named. Always 0 on
	 * a following list.
	 */
	hidden: number;
	items: FollowListItem[];
	limit: number;
	/** The name of the person or publisher the list belongs to. */
	name: string;
	page: number;
	/** Rows that can be listed, over all pages. */
	total: number;
}

/** One day of a stats chart, a day in Singapore time. */
export interface FollowStatsDay {
	/** YYYY-MM-DD */
	date: string;
	/** Followers at the end of the day. */
	followers: number;
	gained: number;
	lost: number;
	uniqueViewers: number;
	views: number;
}

/** One of the most viewed pages of the owner in the range. */
export interface FollowStatsTopItem {
	id: string;
	path: string;
	title: string;
	uniqueViewers: number;
	views: number;
}

/** What the owner of a profile or a publisher sees on their stats page. */
export interface FollowStats {
	/**
	 * The chart days, oldest first. They start at the first day with a
	 * follow or a view (never before), so no day before tracking shows.
	 * Empty while there is nothing yet.
	 */
	daily: FollowStatsDay[];
	days: FollowStatsRange;
	/** The handle or slug. */
	key: string;
	kind: FollowTargetKind;
	name: string;
	timeZone: string;
	top: FollowStatsTopItem[];
	totals: {
		/** Followers now. */
		followers: number;
		gained: number;
		lost: number;
		uniqueViewers: number;
		views: number;
	};
}

/** One day of a post's views. */
export interface PostStatsDay {
	/** YYYY-MM-DD */
	date: string;
	uniqueViewers: number;
	views: number;
}

/** What the author of a post sees on its stats page. */
export interface PostStats {
	/**
	 * The chart days, oldest first, from the first day with a view (never
	 * before). Empty while the range has no view.
	 */
	daily: PostStatsDay[];
	days: FollowStatsRange;
	/** The author's handle, for the way back to all their stats. */
	handle: string;
	id: string;
	/** The post's own page. */
	path: string;
	timeZone: string;
	/** The start of the post's words, as a title. */
	title: string;
	totals: {
		/** Opens of the post's page in all time. */
		allTimeViews: number;
		uniqueViewers: number;
		views: number;
	};
}
