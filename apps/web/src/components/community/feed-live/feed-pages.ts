import type { PageResult } from "@updatenight/types";
import type { NewsStory } from "@/src/components/news/news-card";
import { FEED_NEWS_PAGE, FEED_POSTS_PAGE } from "@/src/lib/feed-mix";
import { type FeedSort, postsSort } from "@/src/lib/feed-sort";
import { firstPage, type Stream } from "./use-feed-return";

export function hasMore<T>(result: PageResult<T>, size: number): boolean {
	if (result.items.length < size) {
		return false;
	}
	return result.total > 0 ? result.page * size < result.total : true;
}

/** Not even the first page of it could be loaded. */
export function neverLoaded(stream: Stream<unknown>): boolean {
	return stream.page === 0;
}

/**
 * The page of each stream to ask for next, null for none. What never loaded
 * comes first, alone, so the feed is whole before it goes on.
 */
export function nextPages(
	posts: Stream<unknown>,
	news: Stream<unknown>
): { news: number | null; posts: number | null } {
	const starts = neverLoaded(posts) || neverLoaded(news);
	const next = (stream: Stream<unknown>) =>
		stream.more && (!starts || neverLoaded(stream)) ? stream.page + 1 : null;
	return { news: next(news), posts: next(posts) };
}

/**
 * The news back at its first page, as the feed starts again from the top:
 * a fresh first page when there is one, else the first stories loaded.
 */
export function newsFromTop(
	current: Stream<NewsStory>,
	page: PageResult<NewsStory> | null
): Stream<NewsStory> {
	if (page) {
		return {
			items: page.items,
			more: hasMore(page, FEED_NEWS_PAGE),
			page: 1,
		};
	}
	if (neverLoaded(current)) {
		return current;
	}
	return {
		items: current.items.slice(0, FEED_NEWS_PAGE),
		more: current.more || current.items.length > FEED_NEWS_PAGE,
		page: 1,
	};
}

/**
 * What was loaded, after the server sent the first page of the same feed
 * again (a post was sent, something was saved): the new page goes on top and
 * the pages below stay. It starts over when nothing below the first page was
 * loaded, or when the new page does not reach the old rows.
 */
export function withFreshTop<T>(
	current: Stream<T>,
	fresh: T[],
	size: number,
	keyOf: (item: T) => string
): Stream<T> {
	const keys = new Set(fresh.map(keyOf));
	const below = current.items.filter((item) => !keys.has(keyOf(item)));
	if (current.page < 2 || below.length === current.items.length) {
		return firstPage(fresh, size);
	}
	return { ...current, items: [...fresh, ...below] };
}

interface ServerPage<T> {
	keyOf: (item: T) => string;
	/** It is the first page of the feed on screen. */
	same: boolean;
	size: number;
}

/**
 * What was loaded, after the server sent the page again: `same` for the same
 * feed. When the server could not read it (null), the rows on screen stay;
 * another feed has none of its own yet.
 */
export function withServerPage<T>(
	current: Stream<T>,
	fresh: T[] | null,
	{ keyOf, same, size }: ServerPage<T>
): Stream<T> {
	if (!same) {
		return firstPage(fresh, size);
	}
	return fresh ? withFreshTop(current, fresh, size, keyOf) : current;
}

export const postsPath = (sort: FeedSort, page: number) =>
	`/api/community/feed?sort=${postsSort(sort)}&limit=${FEED_POSTS_PAGE}&page=${page}`;
export const newsPath = (page: number) =>
	`/api/news?limit=${FEED_NEWS_PAGE}&page=${page}`;
