"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appendNew } from "@/src/lib/feed-mix";
import { keepFeedPart } from "@/src/lib/feed-spot";
import { nearsEnd, scrollArea, viewTopOf } from "@/src/lib/scroll-area";
import type { FeedStatus } from "./feed-live/feed-rows";
import { type MixedItem, mixedKey } from "./mixed-items";

const PRELOAD_MARGIN = "1200px 0px";

/** A page of rows, and where the next one starts: null at the end. */
export interface PagedRows<Next> {
	items: MixedItem[];
	next: Next | null;
}

/**
 * The rows of a tab that reads its own pages: the first page as it opens (or
 * the rows Back brought), the next one as the reader nears the end, and each
 * row once. What it has loaded is kept as `part`, for Back to the feed.
 */
export function usePagedFeed<Next>({
	first,
	initial,
	load,
	part,
}: {
	/** Where the first page starts. */
	first: Next;
	/** The rows it had when the reader left the feed, brought back by Back. */
	initial?: PagedRows<Next>;
	/** Reads a page; null when the tab shows something else instead. */
	load: (from: Next) => Promise<PagedRows<Next> | null>;
	part: string;
}) {
	// A tab left with no rows has none to bring back: it reads them again.
	const [kept] = useState(() =>
		initial && initial.items.length > 0 ? initial : null
	);
	const [rows, setRows] = useState<PagedRows<Next> | null>(kept);
	const [status, setStatus] = useState<FeedStatus>(kept ? "idle" : "loading");
	const sentinel = useRef<HTMLDivElement>(null);
	const busy = useRef(false);
	const start = useRef(first);
	const read = useRef(load);
	read.current = load;

	const loadFrom = useCallback(async (from: Next) => {
		if (busy.current) {
			return;
		}
		busy.current = true;
		setStatus("loading");
		try {
			const page = await read.current(from);
			if (!page) {
				return;
			}
			setRows((current) => ({
				items: appendNew(
					from === start.current ? [] : (current?.items ?? []),
					page.items,
					mixedKey
				),
				next: page.next,
			}));
			setStatus("idle");
		} catch {
			setStatus("error");
		} finally {
			busy.current = false;
		}
	}, []);

	const restart = useCallback(() => loadFrom(start.current), [loadFrom]);

	useEffect(() => {
		if (!kept) {
			restart();
		}
	}, [kept, restart]);

	useEffect(() => {
		if (rows) {
			keepFeedPart(part, rows);
		}
	}, [part, rows]);

	const next = rows?.next ?? null;
	const loadMore = useCallback(
		() => loadFrom(next ?? start.current),
		[loadFrom, next]
	);
	useEffect(() => {
		const target = sentinel.current;
		if (!target || next === null || status !== "idle") {
			return;
		}
		// The page scrolls inside its own area; watch from there, like the feed.
		const root = scrollArea(target);
		const observer = new IntersectionObserver(
			(entries) => {
				const top = viewTopOf(root);
				if (entries.some((entry) => nearsEnd(entry, top))) {
					loadMore();
				}
			},
			{ root, rootMargin: PRELOAD_MARGIN }
		);
		observer.observe(target);
		return () => observer.disconnect();
	}, [loadMore, next, status]);

	return {
		done: next === null,
		/** Null until the first page has landed. */
		items: rows?.items ?? null,
		loadMore,
		restart,
		sentinel,
		status,
	};
}
