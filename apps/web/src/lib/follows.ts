import {
	type FollowListResult,
	type FollowState,
	type FollowTargetKind,
	type FollowTopicKind,
	followTopicPath,
	isFollowTopicKind,
} from "@updatenight/types";

/** The page of a person (by handle), a publisher (by slug) or a topic. */
export function followPagePath(kind: FollowTargetKind, key: string): string {
	if (isFollowTopicKind(kind)) {
		return followTopicPath(kind, key);
	}
	const base = kind === "person" ? "/people" : "/publishers";
	return `${base}/${encodeURIComponent(key)}`;
}

/** The page that lists a person's or publisher's followers. */
export function followersPath(kind: FollowTargetKind, key: string): string {
	return `${followPagePath(kind, key)}/followers`;
}

/** The page that lists who a person follows. */
export function followingPath(handle: string): string {
	return `${followPagePath("person", handle)}/following`;
}

/**
 * Where a person's list asked for by an earlier handle is today, on the same
 * page of it. Null when the address is right, or the API does not say.
 */
export function movedListPath(
	asked: string,
	today: string | undefined,
	list: "followers" | "following",
	page: number
): string | null {
	if (!today || asked.toLowerCase() === today) {
		return null;
	}
	const path =
		list === "followers"
			? followersPath("person", today)
			: followingPath(today);
	return page > 1 ? `${path}?page=${page}` : path;
}

/** The owner's stats page: your own at /portfolio, a publisher's under it. */
export function followStatsPath(kind: FollowTargetKind, key: string): string {
	return kind === "person"
		? "/portfolio/stats"
		: `${followPagePath(kind, key)}/stats`;
}

/** The stats page of one post, for its author only. */
export function postStatsPath(id: string): string {
	return `/posts/${encodeURIComponent(id)}/stats`;
}

/** A stats page with its range; 30 days is the plain address. */
export function statsRangeHref(basePath: string, days: number): string {
	return days === 30 ? basePath : `${basePath}?days=${days}`;
}

/** The API path of the follows of a person, a publisher or a topic. */
export function followApiPath(kind: FollowTargetKind, key: string): string {
	return `/api/follows/${kind}/${encodeURIComponent(key)}`;
}

/** The API path of the daily summary of a followed topic. */
export function followDailyPath(kind: FollowTopicKind, key: string): string {
	return `${followApiPath(kind, key)}/daily`;
}

/**
 * Sent when a follow was saved away from its button, such as the one somebody
 * pressed before they had an account. Its detail is a FollowNews.
 */
export const FOLLOWED_EVENT = "un:followed";

interface FollowNews {
	path: string;
	state: FollowState;
}

/** Tells every Follow button of the target what the server holds now. */
export function announceFollow(
	kind: FollowTargetKind,
	key: string,
	state: FollowState
): void {
	window.dispatchEvent(
		new CustomEvent<FollowNews>(FOLLOWED_EVENT, {
			detail: { path: followApiPath(kind, key), state },
		})
	);
}

/** The state a FOLLOWED_EVENT brings for the follows at `path`, else null. */
export function followNewsFor(event: Event, path: string): FollowState | null {
	const { detail } = event as CustomEvent<FollowNews | null>;
	return detail?.path === path ? detail.state : null;
}

const number = new Intl.NumberFormat("en-US");

/** "1 follower", "1,204 followers". */
export function followersLabel(count: number): string {
	return `${number.format(count)} ${count === 1 ? "follower" : "followers"}`;
}

/** "12 following". */
export function followingLabel(count: number): string {
	return `${number.format(count)} following`;
}

/**
 * The state the Follow button shows at once, before the server answers:
 * followed or not, with the follower count moved by one. A press that does
 * not change anything leaves the state as it is. The daily summary of a topic
 * goes with the follow, and the server says if a new one can have it.
 */
export function optimisticFollow(
	state: FollowState,
	followed: boolean
): FollowState {
	if (state.followed === followed) {
		return state;
	}
	const { daily: _, ...rest } = state;
	return {
		...rest,
		followed,
		followers: Math.max(0, state.followers + (followed ? 1 : -1)),
	};
}

/** The note under a followers list for the ones without a public profile. */
export function hiddenFollowersNote(hidden: number): string | null {
	if (hidden <= 0) {
		return null;
	}
	return hidden === 1
		? "1 more follower has no public profile."
		: `${number.format(hidden)} more followers have no public profile.`;
}

/** The number of pages of a list, at least 1. */
export function listPages(list: FollowListResult): number {
	return Math.max(1, Math.ceil(list.total / Math.max(1, list.limit)));
}

/** The `page` of a list page's query, 1 when missing or not a page. */
export function listPageOf(value: string | string[] | undefined): number {
	const page = Number(Array.isArray(value) ? value[0] : value);
	return Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1;
}

/** The ranges of the stats pages. Kept here for server pages too. */
export const FOLLOW_STATS_DAYS = [7, 30, 90] as const;

/** The `days` of a stats page's query: 7, 30 or 90, else 30. */
export function statsDaysOf(value: string | string[] | undefined): number {
	const days = Number(Array.isArray(value) ? value[0] : value);
	return (FOLLOW_STATS_DAYS as readonly number[]).includes(days) ? days : 30;
}
