/** How many posts sit between two news stories in the home feed. */
export const POSTS_PER_STORY = 2;

/** How many stories after the last post still get a row of their own. */
export const TAIL_STORIES = 3;

export type FeedItem<Post, Story> =
	| { kind: "post"; post: Post }
	| { kind: "news"; story: Story }
	| { kind: "digest"; stories: Story[] };

/**
 * The home feed: the posts in their order, with one news story after every
 * POSTS_PER_STORY posts. Stories left over (few posts) go at the end: the
 * first TAIL_STORIES as rows, the rest folded into one digest of headlines,
 * so news never fills the feed. A single story left to fold stays a row.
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
	const tail = news.slice(next);
	const rows = tail.length === TAIL_STORIES + 1 ? tail.length : TAIL_STORIES;
	for (const story of tail.slice(0, rows)) {
		items.push({ kind: "news", story });
	}
	const folded = tail.slice(rows);
	if (folded.length > 0) {
		items.push({ kind: "digest", stories: folded });
	}
	return items;
}
