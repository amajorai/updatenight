"use client";

import type { ReactNode } from "react";
import type { FeedSort } from "@/src/lib/feed-sort";
import { FollowingFeed, type FollowingKept } from "./following-feed";
import { TrendingFeed, type TrendingKept } from "./trending-feed";

/** The tabs of the feed that read their own rows: Trending and Following. */
export function PagedTab({
	authenticated,
	card,
	following,
	onUnavailable,
	sort,
	trending,
}: {
	authenticated: boolean;
	/** The card that stands under the rows. */
	card: ReactNode;
	/** The rows each tab had when the reader left the feed. */
	following?: FollowingKept;
	/** Trending has too little to show. */
	onUnavailable: () => void;
	sort: FeedSort;
	trending?: TrendingKept;
}) {
	return (
		<>
			{sort === "following" ? (
				<FollowingFeed authenticated={authenticated} initial={following} />
			) : (
				<TrendingFeed
					authenticated={authenticated}
					initial={trending}
					onUnavailable={onUnavailable}
				/>
			)}
			{card}
		</>
	);
}
