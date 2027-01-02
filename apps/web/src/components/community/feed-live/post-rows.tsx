"use client";

import { type ComponentProps, useMemo } from "react";
import type { FeedSort } from "@/src/lib/feed-sort";
import { ReadingList } from "../feed-reading/reading-list";
import { FeedFoot, FeedRows } from "./feed-rows";

/**
 * Recent and the posts under For you, down to their end. Recent is in time
 * order, so it keeps where the reader stopped.
 */
export function PostRows({
	empty,
	nothing,
	onMore,
	sentinel,
	sort,
	...rows
}: Omit<ComponentProps<typeof FeedRows>, "surface"> &
	Pick<ComponentProps<typeof FeedFoot>, "nothing" | "sentinel"> & {
		/** There are no posts and no news at all. */
		empty: boolean;
		onMore: () => void;
		sort: FeedSort;
	}) {
	const { authenticated, done, posts, status, switching } = rows;
	// While the sort switches, the posts are still those of the tab before.
	const items = useMemo(
		() =>
			switching ? null : posts.map((post) => ({ kind: "post" as const, post })),
		[posts, switching]
	);
	return (
		<ReadingList
			authenticated={authenticated}
			done={done}
			items={items}
			loadMore={onMore}
			status={status}
			tab={sort}
		>
			<FeedRows {...rows} surface={sort === "for-you" ? "for-you" : "feed"} />
			{!(empty || switching) && (
				<FeedFoot
					done={done}
					nothing={nothing}
					onRetry={onMore}
					sentinel={sentinel}
					status={status}
				/>
			)}
		</ReadingList>
	);
}
