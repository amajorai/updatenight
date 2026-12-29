"use client";

import type {
	CommunityPost,
	PageResult,
	ShowcaseProject,
} from "@updatenight/types";
import { BriefcaseBusiness } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AgentOnboardingCard } from "@/src/components/agent-onboarding/agent-onboarding-card";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import type { NewsStory } from "@/src/components/news/news-card";
import { apiGet } from "@/src/lib/api";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import { mergeNew } from "@/src/lib/feed-live";
import { appendNew, FEED_NEWS_PAGE, FEED_POSTS_PAGE } from "@/src/lib/feed-mix";
import { type FeedSort, feedTabs, postsSort } from "@/src/lib/feed-sort";
import { nearsEnd, scrollArea, viewTopOf } from "@/src/lib/scroll-area";
import { useViewer } from "@/src/lib/use-viewer";
import type { ComposerViewer } from "../composer/composer-model";
import { FloatingComposer } from "../composer/floating-composer";
import { EmptyState } from "./empty-state";
import { FeedFoot, FeedRows, type FeedStatus } from "./feed-live/feed-rows";
import { TabsWithNewPosts } from "./feed-live/new-posts-pill";
import { PullToRefresh } from "./feed-live/pull-to-refresh";
import {
	firstPage,
	type Stream,
	useFeedReturn,
	useKeepFeed,
} from "./feed-live/use-feed-return";
import { useFeedSpot } from "./feed-live/use-feed-spot";
import { useNewPosts } from "./feed-live/use-new-posts";
import { ForYouFeed } from "./for-you-feed";
import { TrendingFeed } from "./trending-feed";
import { useForYouDefault } from "./use-for-you-default";
import { WelcomeBanner } from "./welcome-banner";

/** The floating composer writes new posts on the feed. */
const FEED_PLACE = { kind: "feed" } as const;

/** Start loading the next page this far before the end of the feed. */
const PRELOAD_MARGIN = "1200px 0px";

type Sort = FeedSort;

function hasMore<T>(result: PageResult<T>, size: number): boolean {
	if (result.items.length < size) {
		return false;
	}
	return result.total > 0 ? result.page * size < result.total : true;
}

/**
 * The news back at its first page, as the feed starts again from the top:
 * a fresh first page when there is one, else the first stories loaded.
 */
function newsFromTop(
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

const postsPath = (sort: Sort, page: number) =>
	`/api/community/feed?sort=${postsSort(sort)}&limit=${FEED_POSTS_PAGE}&page=${page}`;
const newsPath = (page: number) =>
	`/api/news?limit=${FEED_NEWS_PAGE}&page=${page}`;

const postKey = (post: CommunityPost) => post.id;
const storyKey = (story: NewsStory) => story._id;

/** Waits before each quiet retry of a page, so a short server blip never stops the feed. */
const RETRY_DELAYS_MS = [1000, 3000];

async function withRetries<T>(load: () => Promise<T>): Promise<T> {
	for (const delay of RETRY_DELAYS_MS) {
		try {
			return await load();
		} catch {
			await new Promise((resolve) => setTimeout(resolve, delay));
		}
	}
	return load();
}

export function FeedClient({
	forYouFirst: serverForYouFirst,
	initialPosts,
	initialSort,
	news: initialNews,
	onboardCard,
	projects,
	trending: serverTrending,
	viewer: serverViewer,
	welcome,
}: {
	/** The server saw the cookie that For you is set: it leads the tabs. */
	forYouFirst: boolean;
	initialPosts: CommunityPost[];
	initialSort: Sort;
	news: NewsStory[];
	/** The MCP, skill and CLI card is not hidden in this browser. */
	onboardCard: boolean;
	projects: ShowcaseProject[];
	/** The API ranks enough for Trending: the tab shows. */
	trending: boolean;
	/** The signed-in person, or null for a visitor. */
	viewer: ComposerViewer | null;
	/** The banner that says what Update Night is, or null once it is closed. */
	welcome: { picks: DiscoveryEntry[] } | null;
}) {
	// Back to the feed: the rows that were loaded and the spot, as they were.
	const comeBack = useFeedReturn({
		initialNews,
		initialPosts,
		initialSort,
		serverTrending,
	});
	const { keepsRows, start } = comeBack;
	const [posts, setPosts] = useState(start.posts);
	const [news, setNews] = useState(start.news);
	const [sort, setSort] = useState(start.sort);
	// Trending as the server saw it; gone for this visit if it comes back empty.
	const [trendingOn, setTrendingOn] = useState(start.trendingOn);
	const [switching, setSwitching] = useState(false);
	const [status, setStatus] = useState<FeedStatus>("idle");
	// A new number each time switched posts arrive, so they rise in again.
	const [arrival, setArrival] = useState(0);
	// Stories For you already shows over the feed.
	const [forYouStories, setForYouStories] = useState<Set<string>>(
		() => new Set()
	);
	// A new number on each pull to refresh, so For you loads again too.
	const [refreshes, setRefreshes] = useState(0);
	const latest = useRef(start.sort);
	// A new number each time the feed starts again from page 1, so a page
	// asked for before it lands nowhere.
	const restarts = useRef(0);
	// Set once the person picks a tab, so the default never moves them after.
	// Coming Back counts as chosen: the tab they left on stays.
	const chosen = useRef(comeBack.restored);
	const busy = useRef(false);
	const root = useRef<HTMLDivElement>(null);
	const sentinel = useRef<HTMLDivElement>(null);
	const done = !(posts.more || news.more);
	// The pill on the tabs that list posts by time or for this person;
	// Trending is a ranked mix with no "newer" to count.
	const newPosts = useNewPosts({
		enabled: sort !== "trending" && !switching,
		fromNow: sort === "for-you",
		shown: posts.items,
	});
	const [loadingNew, setLoadingNew] = useState(false);
	// The page server does not always see the session: the cookie can belong
	// to the API host alone. The browser session does, so a signed-in person
	// gets the composer and the right banner from it. Until it has loaded,
	// the answer of the server stands and nothing moves.
	const browser = useViewer(Boolean(serverViewer));
	const viewer: ComposerViewer | null =
		serverViewer ??
		(browser.viewer
			? {
					id: browser.viewer.id ?? "",
					image: browser.viewer.image,
					name:
						browser.viewer.name ||
						browser.viewer.username ||
						browser.viewer.email ||
						"",
				}
			: null);
	const closedByAccount = Boolean(browser.viewer?.welcomeClosedAt);
	const signedIn = Boolean(viewer);

	useEffect(() => {
		// Back brought the rows the reader had; the same first page from the
		// server must not start them over.
		if (keepsRows(initialPosts, initialNews)) {
			return;
		}
		setPosts(firstPage(initialPosts, FEED_POSTS_PAGE));
		setNews(firstPage(initialNews, FEED_NEWS_PAGE));
		setSort(initialSort);
		setStatus("idle");
		setTrendingOn(serverTrending);
		latest.current = initialSort;
	}, [initialPosts, initialNews, initialSort, serverTrending, keepsRows]);

	/**
	 * Change the sort in place, like the tabs on X: the pill slides, the
	 * address follows, and the posts swap when they arrive, with no full
	 * page reload between. The feed starts again from the top.
	 */
	async function chooseSort(value: string) {
		chosen.current = true;
		const next: Sort =
			value === "for-you" || value === "trending" ? value : "recent";
		latest.current = next;
		setSort(next);
		setSwitching(true);
		window.history.replaceState(null, "", `/?sort=${next}`);
		try {
			const page = await apiGet<PageResult<CommunityPost>>(postsPath(next, 1));
			if (latest.current === next) {
				setPosts({
					items: page.items,
					more: hasMore(page, FEED_POSTS_PAGE),
					page: 1,
				});
				// Back to the first stories too, so new posts slot in above them.
				setNews((current) => newsFromTop(current, null));
				setStatus("idle");
				setArrival((count) => count + 1);
			}
		} catch {
			// Fall back to the full page load, which shows its own errors.
			window.location.assign(`/?sort=${next}`);
		} finally {
			if (latest.current === next) {
				setSwitching(false);
			}
		}
	}

	/**
	 * Trending came back with too little to show: the tab goes for this
	 * visit and the feed moves to the tab it would open on.
	 */
	function leaveTrending() {
		setTrendingOn(false);
		if (latest.current === "trending") {
			chooseSort(forYouFirst ? "for-you" : "recent");
		}
	}

	/**
	 * The pill: the new posts go on top, each once; true once they are in,
	 * so the pill can bring the feed to them. More than one load of them
	 * starts the feed again from the top.
	 */
	async function showNewPosts(): Promise<boolean> {
		const forSort = latest.current;
		setLoadingNew(true);
		try {
			const fresh = await newPosts.load();
			if (!fresh || latest.current !== forSort) {
				return false;
			}
			if (fresh.restart) {
				await refresh();
			} else {
				setPosts((current) => ({
					...current,
					items: mergeNew(current.items, fresh.items),
				}));
			}
			return true;
		} catch {
			toast.error("Could not load the new posts. Try again.");
			return false;
		} finally {
			setLoadingNew(false);
		}
	}

	/**
	 * Pull to refresh: page 1 of the sort shown and of the news again, which
	 * has the new posts the pill counted, and the pages below start over.
	 */
	async function refresh() {
		const forSort = latest.current;
		try {
			const [postPage, newsPage] = await Promise.all([
				apiGet<PageResult<CommunityPost>>(postsPath(forSort, 1)),
				// The posts matter most: without fresh news the first stories stay.
				apiGet<PageResult<NewsStory>>(newsPath(1)).catch(() => null),
			]);
			if (latest.current !== forSort) {
				return;
			}
			restarts.current++;
			setPosts({
				items: postPage.items,
				more: hasMore(postPage, FEED_POSTS_PAGE),
				page: 1,
			});
			setNews((current) => newsFromTop(current, newsPage));
			newPosts.clear();
			setStatus("idle");
			setArrival((count) => count + 1);
			setRefreshes((count) => count + 1);
		} catch {
			toast.error("Could not refresh the feed. Try again.");
		}
	}

	const forYouFirst = useForYouDefault({
		choose: chooseSort,
		chosen,
		current: latest,
		serverForYouFirst,
		signedIn,
	});

	/**
	 * The next page of posts and of stories together, so they keep their
	 * mix (a story after every two posts) and land under what is read.
	 */
	const loadMore = useCallback(async () => {
		if (busy.current || done || switching) {
			return;
		}
		busy.current = true;
		const forSort = latest.current;
		const restart = restarts.current;
		setStatus("loading");
		try {
			const [postPage, newsPage] = await withRetries(() =>
				Promise.all([
					posts.more
						? apiGet<PageResult<CommunityPost>>(
								postsPath(forSort, posts.page + 1)
							)
						: null,
					news.more
						? apiGet<PageResult<NewsStory>>(newsPath(news.page + 1))
						: null,
				])
			);
			if (latest.current !== forSort || restarts.current !== restart) {
				return;
			}
			if (postPage) {
				setPosts((current) => ({
					items: appendNew(current.items, postPage.items, postKey),
					more: hasMore(postPage, FEED_POSTS_PAGE),
					page: current.page + 1,
				}));
			}
			if (newsPage) {
				setNews((current) => ({
					items: appendNew(current.items, newsPage.items, storyKey),
					more: hasMore(newsPage, FEED_NEWS_PAGE),
					page: current.page + 1,
				}));
			}
			setStatus("idle");
		} catch {
			setStatus("error");
		} finally {
			busy.current = false;
		}
	}, [done, news.more, news.page, posts.more, posts.page, switching]);

	useEffect(() => {
		const target = sentinel.current;
		if (!target || done || status !== "idle") {
			return;
		}
		// The page scrolls inside its own area, not the window. Watching from
		// that area lets the margin start the next page early.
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
	}, [done, loadMore, status]);

	useFeedSpot(root, comeBack.back, sort);
	useKeepFeed({ news, posts, sort, trendingOn });

	const empty = posts.items.length === 0 && news.items.length === 0;
	const forYou = sort === "for-you";
	const trending = sort === "trending";
	const surface = forYou ? "for-you" : "feed";
	// Under 1280px there is no right column: its first card stands in the feed.
	const toolsCard = onboardCard && (
		<AgentOnboardingCard
			className="my-3 xl:hidden"
			welcome={Boolean(welcome)}
		/>
	);
	const feedNews = forYou
		? news.items.filter((story) => !forYouStories.has(story._id))
		: news.items;

	return (
		<div className="relative" ref={root}>
			{/* `relative` keeps the hidden labels of the cards inside the scroll
			    area of the page; without it they add a second scrollbar. */}
			<h1 className="sr-only">Update Night</h1>
			<PullToRefresh disabled={switching} onRefresh={refresh} />
			{welcome && !closedByAccount && (
				<WelcomeBanner picks={welcome.picks} signedIn={Boolean(viewer)} />
			)}
			<TabsWithNewPosts
				authors={newPosts.authors}
				busy={loadingNew}
				count={trending ? 0 : newPosts.count}
				onShow={showNewPosts}
			>
				<SlidingTabs
					active={sort}
					label="Sort the feed"
					onChoose={chooseSort}
					tabs={feedTabs(forYouFirst, trendingOn)}
				/>
			</TabsWithNewPosts>

			{/* On a phone the rows reach a little into the page margin, so the
			    words keep their width beside the pictures. */}
			<div className="-mx-2 mt-5 sm:mx-0">
				{forYou && (
					<ForYouFeed
						authenticated={Boolean(viewer)}
						initial={comeBack.forYou}
						key={refreshes}
						onStories={setForYouStories}
					/>
				)}

				{trending && (
					<TrendingFeed
						authenticated={Boolean(viewer)}
						initial={comeBack.trending}
						key={refreshes}
						onUnavailable={leaveTrending}
					/>
				)}
				{trending && toolsCard}

				{!trending && (
					<FeedRows
						arrival={arrival}
						authenticated={Boolean(viewer)}
						card={toolsCard}
						news={feedNews}
						posts={posts.items}
						priorityStory={news.items[0]}
						status={status}
						surface={surface}
						switching={switching}
					/>
				)}

				{!(trending || empty || switching) && (
					<FeedFoot
						done={done}
						onRetry={loadMore}
						sentinel={sentinel}
						status={status}
					/>
				)}

				{empty && !trending && (
					<EmptyState
						actionHref="/portfolio"
						actionLabel="Create profile"
						description="Be the first to post."
						icon={BriefcaseBusiness}
						title="No posts yet"
					/>
				)}
			</div>
			{/* Visitors read the feed. Only a signed-in person gets the composer. */}
			{viewer && (
				<FloatingComposer
					place={FEED_PLACE}
					projects={projects}
					returnTo="/"
					viewer={viewer}
				/>
			)}
		</div>
	);
}
