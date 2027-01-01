/**
 * Insights of one account: how a person's posts and profile do. The API
 * makes these numbers from daily counts, the Insights page shows them.
 */

export const INSIGHT_RANGES = ["7", "30", "90", "all"] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];
export const DEFAULT_INSIGHT_RANGE: InsightRange = "30";

export const isInsightRange = (value: unknown): value is InsightRange =>
	INSIGHT_RANGES.some((range) => range === value);

/** Where somebody was before they opened a post or profile. */
export const INSIGHT_SOURCES = [
	"feed",
	"profile",
	"search",
	"links",
	"newsletter",
	"other",
] as const;
export type InsightSource = (typeof INSIGHT_SOURCES)[number];
export type InsightSourceCounts = Record<InsightSource, number>;

/** Below this many viewers nothing is said about who they were or when. */
export const INSIGHT_MIN_VIEWERS = 5;

/** One day in Singapore time. */
export interface InsightDay {
	/** YYYY-MM-DD */
	date: string;
	/** Followers at the end of the day. */
	followers: number;
	follows: number;
	likes: number;
	linkClicks: number;
	postViews: number;
	profileViews: number;
	replies: number;
	shares: number;
	unfollows: number;
	viewers: number;
}

/** A number against the same number of the days before. */
export interface InsightChange {
	before: number;
	now: number;
	/** Null when there was nothing before to compare with. */
	percent: number | null;
}

export interface InsightTotals {
	followers: number;
	follows: number;
	interactions: number;
	likes: number;
	linkClicks: number;
	netFollowers: number;
	postViews: number;
	profileViews: number;
	replies: number;
	shares: number;
	unfollows: number;
	viewers: number;
	views: number;
}

/** People per country: the largest countries, and everybody else in one. */
export interface InsightCountries {
	others: number;
	/** Two-letter codes, most people first. */
	top: { code: string; count: number }[];
}

export interface AccountInsights {
	/** Followers and others among the viewers; null with too few viewers. */
	audience: { followers: number; others: number } | null;
	/** Each null when the days before were not counted in full. */
	changes: {
		followers: InsightChange | null;
		interactions: InsightChange | null;
		viewers: InsightChange | null;
		/** `postsOnly`: profile views were not counted yet in the days before. */
		views: (InsightChange & { postsOnly: boolean }) | null;
	};
	/** The day likes, profile views, link clicks and sources began to count. */
	countedSince: string;
	/**
	 * Countries of the viewers, and of the followers among them. Each null
	 * while the country of too few people is known.
	 */
	countries: {
		followers: InsightCountries | null;
		viewers: InsightCountries | null;
	};
	days: InsightDay[];
	/** The day follows and unfollows began to count, null while there is none. */
	followsSince: string | null;
	handle: string;
	/** Views per hour of the day, 0 to 23; null with too few viewers. */
	hours: number[] | null;
	name: string;
	range: InsightRange;
	/** Where the views came from; null while none is known. */
	sources: InsightSourceCounts | null;
	/** The zone the hours are in. */
	timeZone: string;
	totals: InsightTotals;
	/** The first day the number of different viewers covers. */
	viewersFrom: string;
	/** The website on the profile, null without one. */
	websiteUrl: string | null;
}

export const INSIGHT_POST_TYPES = ["posts", "replies"] as const;
export type InsightPostType = (typeof INSIGHT_POST_TYPES)[number];
export const INSIGHT_POST_SORTS = ["latest", "views"] as const;
export type InsightPostSort = (typeof INSIGHT_POST_SORTS)[number];

/** One own post in the list beside the overview. */
export interface InsightPost {
	createdAt: string;
	id: string;
	likes: number;
	replies: number;
	shares: number;
	title: string;
	views: number;
}

export interface InsightPostPage {
	items: InsightPost[];
	limit: number;
	page: number;
	total: number;
}
