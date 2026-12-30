import { useCallback, useEffect, useRef, useState } from "react";
import { getNews, getNewTools } from "@/lib/api";
import {
	type Feed,
	isFresh,
	isLeftOpen,
	mergeFeed,
	readFeed,
	TIMEOUT_MS,
	TOOL_COUNT,
	toEntries,
	toStories,
	writeFeed,
} from "@/lib/newtab-feed";

export interface FeedState {
	/** Null until storage or the API had something. */
	feed: Feed | null;
	loading: boolean;
	failed: { news: boolean; tools: boolean };
	retry: () => void;
}

/** The feed kept from last time at once, then a newer one from the API. */
export function useFeed(): FeedState {
	const [feed, setFeed] = useState<Feed | null>(null);
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState({ news: false, tools: false });
	const busy = useRef(false);

	const refresh = useCallback(async (force: boolean) => {
		if (busy.current) return;
		busy.current = true;
		setLoading(true);
		try {
			const old = await readFeed().catch(() => null);
			if (old) setFeed(old);
			if (!force && isFresh(old, Date.now())) {
				// Another tab loaded both parts since this one failed.
				setFailed({ news: false, tools: false });
				return;
			}
			// Without the sign-in: the feed is the same for everyone.
			const options = { anonymous: true, signal: AbortSignal.timeout(TIMEOUT_MS) };
			const [news, tools] = await Promise.allSettled([getNews(7, options), getNewTools(TOOL_COUNT, options)]);
			const loaded = {
				news: news.status === "fulfilled" ? toStories(news.value.items) : null,
				tools: tools.status === "fulfilled" ? toEntries(tools.value.items) : null,
			};
			const next = mergeFeed(old, loaded, Date.now());
			setFeed(next);
			setFailed({ news: loaded.news === null, tools: loaded.tools === null });
			if (loaded.news || loaded.tools) await writeFeed(next).catch(() => undefined);
		} finally {
			busy.current = false;
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void refresh(false);
	}, [refresh]);

	useEffect(() => {
		const onShown = () => {
			if (document.visibilityState === "visible" && isLeftOpen(feed, Date.now())) void refresh(false);
		};
		document.addEventListener("visibilitychange", onShown);
		return () => document.removeEventListener("visibilitychange", onShown);
	}, [feed, refresh]);

	const anyFailed = failed.news || failed.tools;
	useEffect(() => {
		if (!anyFailed) return;
		const onOnline = () => void refresh(true);
		window.addEventListener("online", onOnline);
		return () => window.removeEventListener("online", onOnline);
	}, [anyFailed, refresh]);

	return { feed, loading, failed, retry: () => void refresh(true) };
}
