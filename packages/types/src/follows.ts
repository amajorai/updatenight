import { categoryLandingPath } from "./landings.ts";
import { tagPath } from "./tags.ts";

/**
 * Follows: people follow builders, publishers and topics, and the owners of
 * a profile or a publisher see their followers and views over time. One place
 * for these shapes; the API, the database models and the web app read them
 * from here.
 */

/**
 * What can be followed: a builder profile, a publisher (brand), a tag or a
 * category of the catalog.
 */
export const FOLLOW_TARGET_KINDS = [
	"person",
	"publisher",
	"tag",
	"category",
] as const;

export type FollowTargetKind = (typeof FOLLOW_TARGET_KINDS)[number];

/** The kinds that are a topic: nobody owns one, and it has no stats. */
export const FOLLOW_TOPIC_KINDS = [
	"tag",
	"category",
] as const satisfies readonly FollowTargetKind[];

export type FollowTopicKind = (typeof FOLLOW_TOPIC_KINDS)[number];

export function isFollowTopicKind(kind: string): kind is FollowTopicKind {
	return (FOLLOW_TOPIC_KINDS as readonly string[]).includes(kind);
}

/** A followed topic, as the feed names it. */
export interface FollowTopicRef {
	/** The tag, or the slug of the category. */
	key: string;
	kind: FollowTopicKind;
	/** "#ai-agents" or "Developer Tools". */
	name: string;
}

/**
 * The page of a topic. A category has one page per kind of entry and one
 * follow for all of them; the tools are the page to start at.
 */
export function followTopicPath(kind: FollowTopicKind, key: string): string {
	return kind === "tag" ? tagPath(key) : categoryLandingPath("tool", key);
}

/** The ranges of the stats pages, in days. Views are kept for 90 days. */
export const FOLLOW_STATS_RANGES = [7, 30, 90] as const;

export type FollowStatsRange = (typeof FOLLOW_STATS_RANGES)[number];

/** The follow numbers of a target, as the viewer sees them. */
export interface FollowState {
	/**
	 * The viewer gets a daily summary of this topic. Only there for a topic
	 * the viewer follows, while the server can send alerts.
	 */
	daily?: boolean;
	/** The viewer follows it. False for a visitor. */
	followed: boolean;
	followers: number;
	/** How much this person follows; null for a publisher or a topic. */
	following: number | null;
	/** It is the viewer's own profile, or a publisher of their team. */
	own: boolean;
}

/** One row of a followers or following list. */
export interface FollowListItem {
	/** The handle of a person, a slug, or a tag. */
	key: string;
	kind: FollowTargetKind;
	logo?: string;
	name: string;
	/** When the follow started. */
	since: string;
	/** Headline of a person, description of a publisher, empty for a topic. */
	summary: string;
}

/** A topic on a following list. */
export interface FollowTopicItem extends FollowListItem {
	/** As in FollowState; only on the viewer's own list. */
	daily?: boolean;
}

/** The kinds of row that Following can put together in a group. */
export const FOLLOWING_ROW_KINDS = ["post", "entry", "news"] as const;

export type FollowingRowKind = (typeof FOLLOWING_ROW_KINDS)[number];

/** The most rows of a group that open in the feed. */
export const FOLLOWING_GROUP_MAX = 30;

/** The most names a group shows. */
export const FOLLOWING_GROUP_NAMES = 3;

/**
 * Several new rows of one topic on one day, as one row of Following. It
 * stands where its newest row would.
 */
export interface FollowingGroup {
	/** When its newest row came out, which is where the group stands. */
	at?: string;
	/** The newest row. */
	id: string;
	/** The rows, newest first, at most FOLLOWING_GROUP_MAX. */
	ids: string[];
	itemKind: FollowingRowKind;
	kind: "group";
	/** The first few different names, at most FOLLOWING_GROUP_NAMES. */
	names: string[];
	topic: FollowTopicRef;
	/** All rows of the group. */
	total: number;
}

/** Something to follow, with how many follow it already. */
export interface FollowSuggestion extends Omit<FollowListItem, "since"> {
	followers: number;
}

/** A page of a followers or following list. */
export interface FollowListResult {
	/**
	 * Followers without a public profile: counted, never named. Always 0 on
	 * a following list.
	 */
	hidden: number;
	items: FollowListItem[];
	/**
	 * The handle the person has today, or the publisher's slug. Older servers
	 * leave it out.
	 */
	key?: string;
	limit: number;
	/** The name of the person or publisher the list belongs to. */
	name: string;
	page: number;
	/**
	 * The topics the person follows, newest first. Only on the first page of
	 * a following list; `items` and `total` are people and publishers.
	 */
	topics?: FollowTopicItem[];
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

/** The numbers of a post's insights, in the order they show. */
export const POST_INSIGHT_METRICS = [
	"views",
	"viewers",
	"profileVisits",
	"follows",
] as const;
export type PostInsightMetric = (typeof POST_INSIGHT_METRICS)[number];

/** A number next to the usual one at the same age. */
export type InsightCompare = "higher" | "lower" | "typical";

/** One number of an insights panel. */
export interface InsightMetric {
	/** Null while there is no usual number to compare with. */
	compare: InsightCompare | null;
	/** The middle of the earlier ones at the same age. */
	typical: number | null;
	value: number;
}

/** A total so far, `hour` hours after the start. */
export interface InsightPoint {
	hour: number;
	/** Null for the time before it was counted. */
	post: number | null;
	/** Null while there are too few earlier ones. */
	typical: number | null;
}

/** How one post does against its author's usual post. For its author only. */
export interface PostInsights {
	/** The hours between two points of the chart. */
	bucketHours: number;
	id: string;
	metrics: Record<PostInsightMetric, InsightMetric>;
	/** Views so far since posting; empty for a post older than 90 days. */
	series: InsightPoint[];
	/** How many earlier posts the usual post is made of, 0 when none is. */
	typicalOf: number;
}

/** Someone who liked a post and has a public profile. */
export interface PostActivityPerson {
	/** The reader follows them. */
	followed: boolean;
	handle: string;
	name: string;
	/** The reader themself. */
	own: boolean;
	summary: string;
}

/** Who did something with a post, a page at a time. For its author only. */
export interface PostActivity {
	/** Likes of people without a public profile: counted, never named. */
	hidden: number;
	/** The newest like first. */
	items: PostActivityPerson[];
	/** Every like. */
	likes: number;
	limit: number;
	page: number;
	/** The likes of people with a public profile. */
	total: number;
	views: number;
}
