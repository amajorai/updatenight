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

/**
 * The newest newsletter issue comes no later than after this many rows. News
 * lands all day, so by its date alone a weekly issue sits far down the feed.
 */
export const ISSUE_BY_ROW = 6;

export type FeedItem<Post, Story, Issue = never> =
	| { kind: "post"; post: Post }
	| { kind: "news"; story: Story }
	| { kind: "issue"; issue: Issue };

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

/** When a row was posted, in milliseconds; NaN when it does not say. */
function rowTime(
	item: FeedItem<{ createdAt: string }, { postedAt: string }, unknown>
): number {
	if (item.kind === "post") {
		return Date.parse(item.post.createdAt);
	}
	return item.kind === "news" ? Date.parse(item.story.postedAt) : Number.NaN;
}

/**
 * Puts the newsletter issues (newest first) between the rows of the feed:
 * each one before the first row older than it, and the newest no later than
 * after ISSUE_BY_ROW rows. An issue older than every row loaded waits for the
 * page that reaches its day, so a row on screen never moves; once the feed is
 * `done`, what is left goes at its end.
 */
export function withIssues<
	Post extends { createdAt: string },
	Story extends { postedAt: string },
	Issue extends { sentAt: string | null },
>(
	rows: readonly FeedItem<Post, Story>[],
	issues: readonly Issue[],
	done: boolean
): FeedItem<Post, Story, Issue>[] {
	const items: FeedItem<Post, Story, Issue>[] = [];
	let next = 0;
	const place = (due: (issue: Issue) => boolean) => {
		let issue = issues[next];
		while (issue !== undefined && due(issue)) {
			items.push({ kind: "issue", issue });
			next++;
			issue = issues[next];
		}
	};
	rows.forEach((row, index) => {
		const at = rowTime(row);
		place(
			(issue) =>
				(next === 0 && index === ISSUE_BY_ROW) ||
				Date.parse(issue.sentAt ?? "") > at
		);
		items.push(row);
	});
	if (done) {
		place(() => true);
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
