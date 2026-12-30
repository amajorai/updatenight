"use client";

import type { CommunityPost } from "@updatenight/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NewsStory } from "@/src/components/news/news-card";
import { FEED_NEWS_PAGE, FEED_POSTS_PAGE } from "@/src/lib/feed-mix";
import type { FeedSort } from "@/src/lib/feed-sort";
import { feedPart, keepFeedPart, returnToFeed } from "@/src/lib/feed-spot";
import type { FollowingKept } from "../following-feed";
import type { ForYouPage } from "../for-you-data";
import type { TrendingKept } from "../trending-feed";

/** One stream of the feed (posts or news) and how far it has loaded. */
export interface Stream<T> {
	items: T[];
	more: boolean;
	page: number;
}

/**
 * A stream at its first page. Null is a first page that failed: nothing is
 * loaded yet, so page 1 is the next one to ask for.
 */
export function firstPage<T>(items: T[] | null, size: number): Stream<T> {
	if (!items) {
		return { items: [], more: true, page: 0 };
	}
	return { items, more: items.length >= size, page: 1 };
}

/** What the feed had loaded when the reader left it, for Back. */
export interface FeedKept {
	news: Stream<NewsStory>;
	posts: Stream<CommunityPost>;
	sort: FeedSort;
	trendingOn: boolean;
}

/** The first page the server sent the feed, null for what failed. */
interface ServerFirst {
	initialNews: NewsStory[] | null;
	initialPosts: CommunityPost[] | null;
	initialSort: FeedSort;
	serverTrending: boolean;
}

/**
 * Back to the feed: the rows that were loaded and the spot, as they were.
 * `start` is where the feed starts: what Back kept, else the server's first
 * page. `trending`, `following` and `forYou` are what those tabs had, used once.
 */
export function useFeedReturn(first: ServerFirst) {
	const [back] = useState(returnToFeed);
	const [kept] = useState(() => feedPart<FeedKept>(back, "feed"));
	const trending = useRef(feedPart<TrendingKept>(back, "trending"));
	const following = useRef(feedPart<FollowingKept>(back, "following"));
	const forYou = useRef(feedPart<ForYouPage>(back, "forYou"));
	const seen = useRef(first);
	const [start] = useState<FeedKept>(
		() =>
			kept ?? {
				news: firstPage(first.initialNews, FEED_NEWS_PAGE),
				posts: firstPage(first.initialPosts, FEED_POSTS_PAGE),
				sort: first.initialSort,
				trendingOn: first.serverTrending,
			}
	);

	// What Back brought is used once; a tab opened again later starts fresh.
	useEffect(() => {
		trending.current = undefined;
		following.current = undefined;
		forYou.current = undefined;
	}, []);

	// The server sent the same first page the feed started from: the rows
	// Back brought stay, rather than start over.
	const keepsRows = useCallback(
		(posts: CommunityPost[] | null, news: NewsStory[] | null) =>
			Boolean(kept) &&
			seen.current.initialPosts === posts &&
			seen.current.initialNews === news,
		[kept]
	);

	return {
		back,
		following: following.current,
		forYou: forYou.current,
		keepsRows,
		restored: Boolean(kept),
		start,
		trending: trending.current,
	};
}

/** Keeps what the feed has loaded now, for Back. */
export function useKeepFeed({ news, posts, sort, trendingOn }: FeedKept) {
	useEffect(() => {
		keepFeedPart("feed", { news, posts, sort, trendingOn } satisfies FeedKept);
	}, [news, posts, sort, trendingOn]);
}
