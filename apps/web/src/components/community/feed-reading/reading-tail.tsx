"use client";

import type { CommunityPost, PageResult, ReadingTab } from "@updatenight/types";
import { useEffect } from "react";
import { apiGet } from "@/src/lib/api";
import { FEED_POSTS_PAGE } from "@/src/lib/feed-mix";
import { feedPart, returnToFeed } from "@/src/lib/feed-spot";
import { hasMore } from "../feed-live/feed-pages";
import type { FeedStatus } from "../feed-live/feed-rows";
import {
	type ApiMixedItem,
	type MixedItem,
	toMixedItems,
} from "../mixed-items";
import { PagedFeed } from "../paged-feed";
import { type PagedRows, usePagedFeed } from "../use-paged-feed";

/** How far the rows from the kept place on have loaded. */
export interface TailState {
	done: boolean;
	items: MixedItem[] | null;
	loadMore: () => void;
	status: FeedStatus;
}

const FOLLOWING_PAGE = 20;

/** A page of the tab from a time on; `at` is where the page before ended. */
async function tailPage(
	tab: ReadingTab,
	from: string,
	at: string
): Promise<PagedRows<string>> {
	const until = encodeURIComponent(from);
	if (tab === "following") {
		const answer = await apiGet<{ items: ApiMixedItem[]; next: string | null }>(
			`/api/feed/following?limit=${FOLLOWING_PAGE}&${at ? `after=${at}` : `until=${until}`}`
		);
		return { items: toMixedItems(answer.items), next: answer.next };
	}
	const page = Number(at || 1);
	const answer = await apiGet<PageResult<CommunityPost>>(
		`/api/community/feed?sort=recent&limit=${FEED_POSTS_PAGE}&page=${page}&until=${until}`
	);
	return {
		items: answer.items.map((post) => ({ kind: "post", post })),
		next: hasMore(answer, FEED_POSTS_PAGE) ? String(page + 1) : null,
	};
}

/**
 * The rows from a place far down the tab on, under the ones at the top. It
 * pages on by itself to the end of the tab, and Back finds it as it was.
 */
export function ReadingTail({
	authenticated,
	from,
	onChange,
	tab,
}: {
	authenticated: boolean;
	from: string;
	onChange: (state: TailState) => void;
	tab: ReadingTab;
}) {
	const part = `reading-${tab}-${from}`;
	const { restart, ...feed } = usePagedFeed<string>({
		first: "",
		initial: feedPart<PagedRows<string>>(returnToFeed(), part),
		load: (at) => tailPage(tab, from, at),
		part,
	});
	const { done, items, loadMore, status } = feed;
	useEffect(() => {
		onChange({ done, items, loadMore, status });
	}, [done, items, loadMore, onChange, status]);
	return (
		<PagedFeed
			authenticated={authenticated}
			feed={{ ...feed, restart }}
			loadingLabel="Loading where you left off"
		/>
	);
}
