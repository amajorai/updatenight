/** How often the feed asks how many posts are newer than the ones shown. */
export const NEW_POSTS_POLL_MS = 45_000;

/** The longest wait between checks after failed ones (a 429 or a blip). */
export const NEW_POSTS_MAX_WAIT_MS = 5 * 60_000;

/** Over this count the pill says "99+" (the API stops counting there). */
export const NEW_POSTS_SHOWN_MAX = 99;

/** The most new posts loaded in place; past it the feed starts again from the top. */
export const NEW_POSTS_LOAD = 30;

/** How far the spinner moves for each pixel the finger travels. */
export const PULL_RESISTANCE = 0.5;

/** The spinner never travels further than this, however far the finger goes. */
export const PULL_MAX = 80;

/** Let go past this distance (of the spinner, not the finger) to refresh. */
export const PULL_THRESHOLD = 64;

interface LivePost {
	createdAt: string;
	id: string;
}

const timeOf = (post: LivePost) => {
	const time = Date.parse(post.createdAt);
	return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
};

/** When the newest of the posts was written, or -Infinity for none. */
export function newestTime(posts: readonly LivePost[]): number {
	let newest = Number.NEGATIVE_INFINITY;
	for (const post of posts) {
		newest = Math.max(newest, timeOf(post));
	}
	return newest;
}

/**
 * The time to count new posts from: the newest post shown, or `floor` (the
 * server time the tab started at) when that is later. For you sorts by
 * activity, so its newest post can be older than posts it never meant to
 * show; counting from when it opened keeps those out of the pill. Null
 * while there is nothing to count from.
 */
export function newPostsSince(
	shown: readonly LivePost[],
	floor: number | null
): string | null {
	const since = Math.max(newestTime(shown), floor ?? Number.NEGATIVE_INFINITY);
	return Number.isFinite(since) ? new Date(since).toISOString() : null;
}

/**
 * The new posts on top of the list, newest first, with nothing repeated:
 * a post already in the list keeps its place.
 */
export function mergeNew<T extends LivePost>(
	list: readonly T[],
	fresh: readonly T[]
): T[] {
	const listIds = new Set(list.map((post) => post.id));
	const seen = new Set<string>();
	const top: T[] = [];
	for (const post of fresh) {
		if (!(listIds.has(post.id) || seen.has(post.id))) {
			seen.add(post.id);
			top.push(post);
		}
	}
	return [...top.toSorted((a, b) => timeOf(b) - timeOf(a)), ...list];
}

/** How long to wait before the next check after `failures` failed in a row. */
export function nextCheckIn(failures: number): number {
	return Math.min(NEW_POSTS_POLL_MS * 2 ** failures, NEW_POSTS_MAX_WAIT_MS);
}

/** "1 new post", "4 new posts", "99+ new posts". */
export function newPostsLabel(count: number): string {
	if (count > NEW_POSTS_SHOWN_MAX) {
		return `${NEW_POSTS_SHOWN_MAX}+ new posts`;
	}
	return count === 1 ? "1 new post" : `${count} new posts`;
}

/** How far the finger moves before the gesture counts as a pull or not. */
export const PULL_DECIDE_PX = 8;

/**
 * What a touch that started at the top of the feed is, from how far the
 * finger has moved: too little to tell yet, a pull down, or something else
 * (a scroll up, or a sideways swipe through photos).
 */
export function pullIntent(dx: number, dy: number): "wait" | "pull" | "other" {
	if (Math.hypot(dx, dy) < PULL_DECIDE_PX) {
		return "wait";
	}
	return dy > 0 && dy >= Math.abs(dx) ? "pull" : "other";
}

/** How far the spinner sits for a finger moved `drag` pixels down. */
export function pullDistance(drag: number): number {
	if (drag <= 0) {
		return 0;
	}
	return Math.min(drag * PULL_RESISTANCE, PULL_MAX);
}

/** Whether letting go at this spinner distance refreshes the feed. */
export function pullReady(distance: number): boolean {
	return distance >= PULL_THRESHOLD;
}
