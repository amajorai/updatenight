import type { SelfLibraryState } from "@/src/lib/self-library";

/** The tabs of the home feed. */
export type FeedSort = "recent" | "for-you" | "trending";

/**
 * The cookie that says this browser has set what For you follows. The server
 * reads it, so the feed opens on For you, first in the row, with no flash.
 */
export const FOR_YOU_COOKIE = "un_for_you";

/** A year, renewed on each visit while the picks are there. */
export const FOR_YOU_MAX_AGE = 60 * 60 * 24 * 365;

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

/** Whether the person has set what For you follows: picks, or a finished onboarding. */
export function hasSetForYou(
	state: Pick<SelfLibraryState, "completedAt" | "picks">
): boolean {
	return Boolean(state.completedAt) || state.picks.length > 0;
}

/**
 * The tab the feed opens on. An address that names one keeps it; otherwise
 * For you once it is set, and Recent before.
 */
export function feedSort(
	param: string | undefined,
	forYouSet: boolean
): FeedSort {
	if (param === "recent" || param === "for-you" || param === "trending") {
		return param;
	}
	return forYouSet ? "for-you" : "recent";
}

/** The order the posts API sorts by for a tab: For you reads the busiest. */
export function postsSort(sort: FeedSort): "recent" | "trending" {
	return sort === "recent" ? "recent" : "trending";
}

/** The tabs in their order: For you first once it is set, Trending second. */
export function feedTabs(forYouSet: boolean) {
	return forYouSet
		? [FOR_YOU_TAB, TRENDING_TAB, RECENT_TAB]
		: [RECENT_TAB, TRENDING_TAB, FOR_YOU_TAB];
}
