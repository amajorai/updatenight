import type { SelfLibraryState } from "@/src/lib/self-library";

/** The two tabs of the home feed. */
export type FeedSort = "recent" | "trending";

/**
 * The cookie that says this browser has set what For you follows. The server
 * reads it, so the feed opens on For you, first in the row, with no flash.
 */
export const FOR_YOU_COOKIE = "un_for_you";

/** A year, renewed on each visit while the picks are there. */
export const FOR_YOU_MAX_AGE = 60 * 60 * 24 * 365;

const RECENT_TAB = { href: "/?sort=recent", label: "Recent", value: "recent" };
const FOR_YOU_TAB = {
	href: "/?sort=trending",
	label: "For you",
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
	if (param === "recent" || param === "trending") {
		return param;
	}
	return forYouSet ? "trending" : "recent";
}

/** The tabs in their order: For you first once it is set. */
export function feedTabs(forYouSet: boolean) {
	return forYouSet ? [FOR_YOU_TAB, RECENT_TAB] : [RECENT_TAB, FOR_YOU_TAB];
}
