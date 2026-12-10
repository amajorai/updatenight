/** How often the Recent feed asks for posts newer than the ones shown. */
export const NEW_POSTS_POLL_MS = 60_000;

/** How many author faces the new posts pill shows. */
export const PILL_AVATARS = 3;

/** How far the spinner moves for each pixel the finger travels. */
export const PULL_RESISTANCE = 0.5;

/** The spinner never travels further than this, however far the finger goes. */
export const PULL_MAX = 80;

/** Let go past this distance (of the spinner, not the finger) to refresh. */
export const PULL_THRESHOLD = 64;

interface LivePost {
	author: { handle: string };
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
 * The posts to hold back from a fresh first page: the ones the feed does not
 * show yet and that are newer than its newest post. Older unseen posts are
 * left to the pages below. Posts held from an earlier check stay held, after
 * the new ones, so nothing waiting is lost when more than a page arrives.
 */
export function heldPosts<T extends LivePost>(
	shown: readonly T[],
	held: readonly T[],
	page: readonly T[]
): T[] {
	const shownIds = new Set(shown.map((post) => post.id));
	const newest = newestTime(shown);
	const fresh = page.filter(
		(post) => !shownIds.has(post.id) && timeOf(post) > newest
	);
	const freshIds = new Set(fresh.map((post) => post.id));
	return [
		...fresh,
		...held.filter((post) => !(freshIds.has(post.id) || shownIds.has(post.id))),
	];
}

/** The held posts the feed still does not show, say after a reload. */
export function waitingPosts<T extends LivePost>(
	shown: readonly T[],
	held: readonly T[]
): T[] {
	const shownIds = new Set(shown.map((post) => post.id));
	return held.filter((post) => !shownIds.has(post.id));
}

/**
 * The held posts on top of the list, newest first, with nothing repeated:
 * a post already in the list keeps its place.
 */
export function mergeHeld<T extends LivePost>(
	list: readonly T[],
	held: readonly T[]
): T[] {
	const listIds = new Set(list.map((post) => post.id));
	return [...held.filter((post) => !listIds.has(post.id)), ...list];
}

/** The people behind the held posts, each once, for the faces on the pill. */
export function pillAuthors<T extends LivePost>(
	held: readonly T[],
	max = PILL_AVATARS
): T["author"][] {
	const seen = new Set<string>();
	const authors: T["author"][] = [];
	for (const post of held) {
		if (authors.length >= max) {
			break;
		}
		if (!seen.has(post.author.handle)) {
			seen.add(post.author.handle);
			authors.push(post.author);
		}
	}
	return authors;
}

/** "1 new post", "4 new posts". */
export function newPostsLabel(count: number): string {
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
