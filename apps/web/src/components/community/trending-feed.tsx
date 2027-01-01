"use client";

import { apiGet } from "@/src/lib/api";
import { type ApiMixedItem, toMixedItems } from "./mixed-items";
import { PagedFeed } from "./paged-feed";
import { type PagedRows, usePagedFeed } from "./use-paged-feed";

/** What Trending had loaded, kept for Back to the feed. */
export type TrendingKept = PagedRows<number>;

const PAGE = 20;

const trendingPath = (page: number) =>
	`/api/feed/trending?limit=${PAGE}&page=${page}`;

/**
 * The Trending tab: what is hot on Update Night now, the same for everyone.
 * Tools on GitHub trending and Show HN that YouTube talks about, tools people
 * open most this week, the news most covered, and the busiest posts. The tab
 * shows only when the API ranks enough; if the first page says otherwise,
 * `onUnavailable` takes the tab away instead of showing an empty list.
 */
export function TrendingFeed({
	authenticated,
	initial,
	onUnavailable,
}: {
	authenticated: boolean;
	/** The rows it had when the reader left the feed, brought back by Back. */
	initial?: TrendingKept;
	onUnavailable: () => void;
}) {
	const feed = usePagedFeed<number>({
		first: 1,
		initial,
		load: async (page) => {
			const answer = await apiGet<{
				items: ApiMixedItem[];
				more?: boolean;
				ready?: boolean;
			}>(trendingPath(page));
			const items = toMixedItems(answer.items);
			if (page === 1 && !(answer.ready === true && items.length > 0)) {
				onUnavailable();
				return null;
			}
			return { items, next: answer.more ? page + 1 : null };
		},
		part: "trending",
	});
	return (
		<PagedFeed
			authenticated={authenticated}
			feed={feed}
			loadingLabel="Loading what is trending"
		/>
	);
}
