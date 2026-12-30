import type { SelfLibraryState } from "@/src/lib/self-library";

/** The tabs of the home feed. */
export type FeedSort = "recent" | "for-you" | "trending" | "following";

/** Whether a tab's value is one of the home feed. */
export function isFeedSort(value: string): value is FeedSort {
	return (
		value === "recent" ||
		value === "for-you" ||
		value === "trending" ||
		value === "following"
	);
}

/** Whether a tab lists the posts and news; the others read their own rows. */
export function listsPosts(sort: FeedSort): boolean {
	return sort === "recent" || sort === "for-you";
}

/**
 * The cookie that says this browser has set what For you follows. The server
 * reads it, so the feed opens on For you, first in the row, with no flash.
 */
export const FOR_YOU_COOKIE = "un_for_you";

/** A year, renewed on each visit while the picks are there. */
export const FOR_YOU_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * The read the home page asks, once, to know if Trending shows: the API says
 * `ready` when it ranks enough rows (TRENDING_MIN_ITEMS in the API).
 */
export const TRENDING_STATUS_PATH = "/api/feed/trending?limit=1";

const RECENT_TAB = { href: "/?sort=recent", label: "Recent", value: "recent" };
const FOR_YOU_TAB = {
	href: "/?sort=for-you",
	label: "For you",
	value: "for-you",
};
const TRENDING_TAB = {
	href: "/?sort=trending",
	label: "Trending",
	value: "trending",
};

const FOLLOWING_TAB = {
	href: "/?sort=following",
	label: "Following",
	value: "following",
};

/** Whether the person has set what For you follows: picks, or a finished onboarding. */
export function hasSetForYou(
	state: Pick<SelfLibraryState, "completedAt" | "picks">
): boolean {
	return Boolean(state.completedAt) || state.picks.length > 0;
}

/** Whether an answer of the Trending read says the tab can show. */
export function trendingShown(answer: unknown): boolean {
	return (
		typeof answer === "object" &&
		answer !== null &&
		(answer as { ready?: unknown }).ready === true
	);
}

/**
 * The tab the feed opens on. An address that names one keeps it; otherwise
 * For you once it is set, and Recent before. `?sort=trending` was the For
 * you tab before Trending existed, so while Trending is hidden it opens For
 * you, as the old links and bookmarks meant.
 */
export function feedSort(
	param: string | undefined,
	forYouSet: boolean,
	trending: boolean
): FeedSort {
	if (param === "trending") {
		return trending ? "trending" : "for-you";
	}
	if (param !== undefined && isFeedSort(param)) {
		return param;
	}
	return forYouSet ? "for-you" : "recent";
}

/** The order the posts API sorts by for a tab: For you and Trending read the busiest. */
export function postsSort(sort: FeedSort): "recent" | "trending" {
	return sort === "recent" || sort === "following" ? "recent" : "trending";
}

/**
 * The tabs in their order: For you first once it is set, then Following and
 * Trending. Following is for a signed-in reader, and Trending is left out
 * while the API has too little to rank.
 */
export function feedTabs(
	forYouSet: boolean,
	trending: boolean,
	following: boolean
) {
	const [first, last] = forYouSet
		? [FOR_YOU_TAB, RECENT_TAB]
		: [RECENT_TAB, FOR_YOU_TAB];
	return [
		first,
		...(following ? [FOLLOWING_TAB] : []),
		...(trending ? [TRENDING_TAB] : []),
		last,
	];
}
