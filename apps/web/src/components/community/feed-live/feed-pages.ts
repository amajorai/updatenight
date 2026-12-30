import type { PageResult } from "@updatenight/types";
import type { NewsStory } from "@/src/components/news/news-card";
import { FEED_NEWS_PAGE, FEED_POSTS_PAGE } from "@/src/lib/feed-mix";
import { type FeedSort, postsSort } from "@/src/lib/feed-sort";
import type { Stream } from "./use-feed-return";

export function hasMore<T>(result: PageResult<T>, size: number): boolean {
	if (result.items.length < size) {
		return false;
	}
	return result.total > 0 ? result.page * size < result.total : true;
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
	return {
		items: current.items.slice(0, FEED_NEWS_PAGE),
		more: current.more || current.items.length > FEED_NEWS_PAGE,
		page: 1,
	};
}

export const postsPath = (sort: FeedSort, page: number) =>
	`/api/community/feed?sort=${postsSort(sort)}&limit=${FEED_POSTS_PAGE}&page=${page}`;
export const newsPath = (page: number) =>
	`/api/news?limit=${FEED_NEWS_PAGE}&page=${page}`;
