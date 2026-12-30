"use client";

import type { ReactNode } from "react";
import { FeedFoot } from "./feed-live/feed-rows";
import { FeedSkeleton } from "./feed-live/feed-skeleton";
import { MixedRows } from "./mixed-rows";
import type { usePagedFeed } from "./use-paged-feed";

/** The rows of a paged tab with its waiting, failed and end states. */
export function PagedFeed({
	authenticated,
	empty,
	feed: { done, items, loadMore, sentinel, status },
	loadingLabel,
}: {
	authenticated: boolean;
	/** Stands in place of the rows when the first page has none. */
	empty?: ReactNode;
	feed: ReturnType<typeof usePagedFeed>;
	loadingLabel: string;
}) {
	if (items === null) {
		return status === "error" ? (
			<FeedFoot
				done={false}
				onRetry={loadMore}
				sentinel={sentinel}
				status="error"
			/>
		) : (
			<FeedSkeleton label={loadingLabel} rows={4} />
		);
	}
	if (empty && items.length === 0) {
		return empty;
	}
	return (
		<>
			<MixedRows authenticated={authenticated} items={items} />
			<FeedFoot
				done={done}
				onRetry={loadMore}
				sentinel={sentinel}
				status={status}
			/>
		</>
	);
}
