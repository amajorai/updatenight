import type { Query, QueryClient } from "@tanstack/react-query";
import type { CommunityPost, PostReaction } from "@updatenight/types";

/** The first word of the keys whose answers hold posts. */
const WITH_POSTS: ReadonlySet<unknown> = new Set(["feed", "post", "replies"]);

type Change = (post: CommunityPost) => CommunityPost;

function isPost(value: object): value is CommunityPost {
	return "likeCount" in value && "author" in value && "id" in value;
}

/**
 * Changes every post inside an answer of the API. What did not change stays
 * the same object, so only the changed rows of a list draw again.
 */
export function changeEachPost(data: unknown, change: Change): unknown {
	if (Array.isArray(data)) {
		const next = data.map((one) => changeEachPost(one, change));
		return next.some((one, index) => one !== data[index]) ? next : data;
	}
	if (typeof data !== "object" || data === null) {
		return data;
	}
	const changed = Object.entries(data).flatMap(([key, value]) => {
		const next = changeEachPost(value, change);
		return next === value ? [] : [[key, next] as const];
	});
	const whole =
		changed.length > 0 ? { ...data, ...Object.fromEntries(changed) } : data;
	return isPost(whole) ? change(whole) : whole;
}

function changeQuery(client: QueryClient, query: Query, change: Change): void {
	const { data, dataUpdatedAt } = query.state;
	const next = changeEachPost(data, change);
	if (next !== data) {
		// The answer itself is as old as it was.
		client.setQueryData(query.queryKey, next, { updatedAt: dataUpdatedAt });
	}
}

/**
 * Changes a post on every screen that shows it, so it is still right after
 * Back. A page on its way brings the post as it was, so it is changed again
 * once that page is here.
 */
export function changePosts(client: QueryClient, change: Change): void {
	const cache = client.getQueryCache();
	const queries = cache.findAll({
		predicate: ({ queryKey }) => WITH_POSTS.has(queryKey[0]),
	});
	for (const query of queries) {
		changeQuery(client, query, change);
		if (query.state.fetchStatus === "idle") {
			continue;
		}
		const stop = cache.subscribe((event) => {
			if (event.query !== query) {
				return;
			}
			if (event.type === "removed") {
				stop();
			} else if (query.state.fetchStatus === "idle") {
				stop();
				changeQuery(client, query, change);
			}
		});
	}
}

/**
 * A post after the author turned reactions on or off for a thread. Off takes
 * them from the whole thread; on brings back those of its first post, and the
 * replies are asked for again.
 */
export function withReactionsOf(
	post: CommunityPost,
	threadId: string,
	reactions: PostReaction[] | null,
): CommunityPost {
	if (reactions && post.id === threadId) {
		return { ...post, reactions };
	}
	const inThread = post.id === threadId || post.rootId === threadId;
	if (reactions || !inThread || !post.reactions) {
		return post;
	}
	const { reactions: _hidden, ...rest } = post;
	return rest;
}
