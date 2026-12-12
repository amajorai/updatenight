"use client";

import type { CommunityPost } from "@updatenight/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NewsStory } from "@/src/components/news/news-card";
import { apiGet } from "@/src/lib/api";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import type { ApiEntry } from "@/src/lib/directory-entries";
import { keepFeedPart } from "@/src/lib/feed-spot";
import { nearsEnd, scrollArea, viewTopOf } from "@/src/lib/scroll-area";
import { FeedEntryCard } from "./feed-entry-card";
import { FeedFoot, type FeedStatus } from "./feed-live/feed-rows";
import { FeedSkeleton } from "./feed-live/feed-skeleton";
import { FeedNewsCard } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";
import { toEntry } from "./for-you-data";

/** One row of Trending, as the cards read it. */
type TrendingItem =
	| { entry: DiscoveryEntry; kind: "entry" }
	| { kind: "news"; story: NewsStory }
	| { kind: "post"; post: CommunityPost };

/** An item of GET /api/feed/trending, before the entry is read into a card. */
type ApiTrendingItem =
	| { entry: ApiEntry; kind: "entry" }
	| { kind: "news"; story: NewsStory }
	| { kind: "post"; post: CommunityPost };

/** What Trending had loaded, kept for Back to the feed. */
export interface TrendingKept {
	items: TrendingItem[];
	more: boolean;
	page: number;
}

const PAGE = 20;
const PRELOAD_MARGIN = "1200px 0px";

const trendingPath = (page: number) =>
	`/api/feed/trending?limit=${PAGE}&page=${page}`;

function keyOf(item: TrendingItem): string {
	if (item.kind === "entry") {
		return `entry-${item.entry._id}`;
	}
	if (item.kind === "news") {
		return `news-${item.story._id}`;
	}
	return `post-${item.post.id}`;
}

async function loadPage(page: number) {
	const answer = await apiGet<{
		items: ApiTrendingItem[];
		more?: boolean;
		ready?: boolean;
	}>(trendingPath(page));
	if (!Array.isArray(answer.items)) {
		throw new Error("No rows");
	}
	return {
		items: answer.items.map(
			(item): TrendingItem =>
				item.kind === "entry" ? { ...item, entry: toEntry(item.entry) } : item
		),
		more: answer.more ?? false,
		ready: answer.ready === true,
	};
}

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
	const [items, setItems] = useState<TrendingItem[] | null>(
		initial?.items ?? null
	);
	const [page, setPage] = useState(initial?.page ?? 0);
	const [more, setMore] = useState(initial?.more ?? true);
	const [status, setStatus] = useState<FeedStatus>(
		initial ? "idle" : "loading"
	);
	const restored = useRef(Boolean(initial));
	const sentinel = useRef<HTMLDivElement>(null);
	const busy = useRef(false);
	const unavailable = useRef(onUnavailable);
	unavailable.current = onUnavailable;

	const load = useCallback(async (next: number) => {
		if (busy.current) {
			return;
		}
		busy.current = true;
		setStatus("loading");
		try {
			const answer = await loadPage(next);
			if (next === 1 && !(answer.ready && answer.items.length > 0)) {
				unavailable.current();
				return;
			}
			setItems((current) => {
				const shown = new Set((current ?? []).map(keyOf));
				return [
					...(next === 1 ? [] : (current ?? [])),
					...answer.items.filter((item) => !shown.has(keyOf(item))),
				];
			});
			setPage(next);
			setMore(answer.more);
			setStatus("idle");
		} catch {
			setStatus("error");
		} finally {
			busy.current = false;
		}
	}, []);

	useEffect(() => {
		if (!restored.current) {
			load(1);
		}
	}, [load]);

	useEffect(() => {
		if (items) {
			keepFeedPart("trending", { items, more, page } satisfies TrendingKept);
		}
	}, [items, more, page]);

	const done = !more;
	useEffect(() => {
		const target = sentinel.current;
		if (!target || done || status !== "idle") {
			return;
		}
		// The page scrolls inside its own area; watch from there, like the feed.
		const root = scrollArea(target);
		const observer = new IntersectionObserver(
			(entries) => {
				const top = viewTopOf(root);
				if (entries.some((entry) => nearsEnd(entry, top))) {
					load(page + 1);
				}
			},
			{ root, rootMargin: PRELOAD_MARGIN }
		);
		observer.observe(target);
		return () => observer.disconnect();
	}, [done, load, page, status]);

	if (items === null) {
		return status === "error" ? (
			<FeedFoot
				done={false}
				onRetry={() => load(1)}
				sentinel={sentinel}
				status="error"
			/>
		) : (
			<FeedSkeleton label="Loading what is trending" rows={4} />
		);
	}

	return (
		<>
			<div className="un-arrive space-y-1">
				{items.map((item) => {
					if (item.kind === "entry") {
						return (
							<FeedEntryCard
								authenticated={authenticated}
								entry={item.entry}
								key={keyOf(item)}
								surface="feed"
							/>
						);
					}
					if (item.kind === "news") {
						return (
							<FeedNewsCard
								authenticated={authenticated}
								key={keyOf(item)}
								story={item.story}
								surface="feed"
							/>
						);
					}
					return (
						<FeedPostCard
							authenticated={authenticated}
							initialPost={item.post}
							key={keyOf(item)}
							surface="feed"
						/>
					);
				})}
			</div>
			<FeedFoot
				done={done}
				onRetry={() => load(page + 1)}
				sentinel={sentinel}
				status={status}
			/>
		</>
	);
}
