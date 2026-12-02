/** How many posts sit between two news stories in the home feed. */
export const POSTS_PER_STORY = 2;

export type FeedItem<Post, Story> =
	| { kind: "post"; post: Post }
	| { kind: "news"; story: Story };

/**
 * The home feed: the posts in their order, with one news story after every
 * POSTS_PER_STORY posts. Stories left over (few posts) go at the end.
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
