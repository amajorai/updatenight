/** How many posts sit between two news stories in the home feed. */
export const POSTS_PER_STORY = 2;

/** How many posts the home feed asks for at a time. */
export const FEED_POSTS_PAGE = 20;

/**
 * How many stories the home feed asks for at a time: one for every
 * POSTS_PER_STORY posts of a page, so the next page of both lands after the
 * last row and nothing already on screen moves.
 */
export const FEED_NEWS_PAGE = FEED_POSTS_PAGE / POSTS_PER_STORY;

export type FeedItem<Post, Story> =
	| { kind: "post"; post: Post }
	| { kind: "news"; story: Story };

/**
 * The home feed: the posts in their order, with one news story after every
 * POSTS_PER_STORY posts. Stories left over once the posts run out follow as
 * rows of their own, so the feed reads as one list from top to bottom.
 */
export function mixFeed<Post, Story>(
	posts: readonly Post[],
	news: readonly Story[]
): FeedItem<Post, Story>[] {
	const items: FeedItem<Post, Story>[] = [];
	let next = 0;
	posts.forEach((post, index) => {
		items.push({ kind: "post", post });
		const story = news[next];
		if ((index + 1) % POSTS_PER_STORY === 0 && story !== undefined) {
			items.push({ kind: "news", story });
			next++;
		}
	});
	for (const story of news.slice(next)) {
		items.push({ kind: "news", story });
	}
	return items;
}

/**
 * Adds a page to a list without repeating what is already there: a story
 * published between two page loads pushes the pages down by one.
 */
export function appendNew<T>(
	list: readonly T[],
	page: readonly T[],
	key: (item: T) => string
): T[] {
	const seen = new Set(list.map(key));
	return [...list, ...page.filter((item) => !seen.has(key(item)))];
}
