"use client";

import type {
	CommunityPost,
	PageResult,
	ShowcaseProject,
} from "@updatenight/types";
import type { IssueSummary } from "@updatenight/types/newsletter";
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
import {
	type FeedSort,
	feedTabs,
	isFeedSort,
	listsPosts,
} from "@/src/lib/feed-sort";
import { useViewer } from "@/src/lib/use-viewer";
import { withRetries } from "@/src/lib/with-retries";
import type { ComposerViewer } from "../composer/composer-model";
import { FloatingComposer } from "../composer/floating-composer";
import { EmptyState } from "./empty-state";
import {
	hasMore,
	newsFromTop,
	newsPath,
	nextPages,
	postsPath,
	withServerPage,
} from "./feed-live/feed-pages";
import { FeedFoot, FeedRows, type FeedStatus } from "./feed-live/feed-rows";
import { feedView } from "./feed-live/feed-view";
import { TabsWithNewPosts } from "./feed-live/new-posts-pill";
import { PullToRefresh } from "./feed-live/pull-to-refresh";
import { useFeedEnd } from "./feed-live/use-feed-end";
import { useFeedReturn, useKeepFeed } from "./feed-live/use-feed-return";
import { useFeedSpot } from "./feed-live/use-feed-spot";
import { useHoldRow } from "./feed-live/use-hold-row";
import { useNewPosts } from "./feed-live/use-new-posts";
import { shownIn } from "./for-you-data";
import { ForYouFeed } from "./for-you-feed";
import { PagedTab } from "./paged-tab";
import { useForYouDefault } from "./use-for-you-default";
import { WelcomeBanner } from "./welcome-banner";

/** The floating composer writes new posts on the feed. */
const FEED_PLACE = { kind: "feed" } as const;

type Sort = FeedSort;

const postKey = (post: CommunityPost) => post.id;
const storyKey = (story: NewsStory) => story._id;

export function FeedClient({
	forYouFirst: serverForYouFirst,
	initialPosts,
	initialSort,
	issues,
	news: initialNews,
	onboardCard,
	projects,
	trending: serverTrending,
	viewer: serverViewer,
	welcome,
}: {
	/** The server saw the cookie that For you is set: it leads the tabs. */
	forYouFirst: boolean;
	/** Null when the server could not read them. */
	initialPosts: CommunityPost[] | null;
	initialSort: Sort;
	/** Newsletter issues sent lately, newest first. */
	issues: IssueSummary[];
	/** Null when the server could not read them. */
	news: NewsStory[] | null;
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
	// Posts and stories For you already shows over the feed.
	const [above, setAbove] = useState(() =>
		shownIn(comeBack.forYou?.items ?? [])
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
	// False once the reader went on to another page.
	const mounted = useRef(false);
	const root = useRef<HTMLDivElement>(null);
	const sentinel = useRef<HTMLDivElement>(null);
	const forYou = sort === "for-you";
	const { done, empty, feedNews, feedPosts, footStatus, nothing } = feedView({
		above: forYou ? above : null,
		news,
		posts,
		status,
	});
	// Trending and Following read their own rows, so no pill counts for them.
	const postRows = listsPosts(sort);
	const newPosts = useNewPosts({
		enabled: postRows && !switching,
		fromNow: forYou,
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
	const hold = useHoldRow(root);

	useEffect(() => {
		// Back brought the rows the reader had; the same first page from the
		// server must not start them over.
		if (keepsRows(initialPosts, initialNews)) {
			return;
		}
		// The same feed again, after a post or a save: the pages loaded stay.
		const same = latest.current === initialSort;
		if (same) {
			hold();
		}
		setPosts((current) =>
			withServerPage(current, initialPosts, {
				keyOf: postKey,
				same,
				size: FEED_POSTS_PAGE,
			})
		);
		setNews((current) =>
			withServerPage(current, initialNews, {
				keyOf: storyKey,
				same,
				size: FEED_NEWS_PAGE,
			})
		);
		setSort(initialSort);
		setSwitching(false);
		setStatus("idle");
		setTrendingOn(serverTrending);
		latest.current = initialSort;
	}, [initialPosts, initialNews, initialSort, serverTrending, keepsRows, hold]);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	/** The feed starts over: a page asked for before is not waited for. */
	function startOver() {
		restarts.current++;
		busy.current = false;
		setStatus("idle");
	}

	/**
	 * Change the sort in place, like the tabs on X: the pill slides, the
	 * address follows, and the posts swap when they arrive, with no full
	 * page reload between. The feed starts again from the top.
	 */
	async function chooseSort(value: string) {
		chosen.current = true;
		const next: Sort = isFeedSort(value) ? value : "recent";
		latest.current = next;
		startOver();
		setSort(next);
		setSwitching(true);
		window.history.replaceState(null, "", `/?sort=${next}`);
		if (next === "following") {
			setSwitching(false);
			return;
		}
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
				setArrival((count) => count + 1);
			}
		} catch {
			// Fall back to the full page load, which shows its own errors, unless
			// the reader went on to another tab or page meanwhile.
			if (mounted.current && latest.current === next) {
				window.location.assign(`/?sort=${next}`);
			}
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
			startOver();
			setPosts({
				items: postPage.items,
				more: hasMore(postPage, FEED_POSTS_PAGE),
				page: 1,
			});
			setNews((current) => newsFromTop(current, newsPage));
			newPosts.clear();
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
		const waitedFor = () =>
			latest.current === forSort && restarts.current === restart;
		const next = nextPages(posts, news);
		setStatus("loading");
		try {
			const [postPage, newsPage] = await withRetries(() =>
				Promise.all([
					next.posts
						? apiGet<PageResult<CommunityPost>>(postsPath(forSort, next.posts))
						: null,
					next.news ? apiGet<PageResult<NewsStory>>(newsPath(next.news)) : null,
				])
			);
			if (!waitedFor()) {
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
			if (waitedFor()) {
				setStatus("error");
			}
		} finally {
			// After a new start this belongs to the page asked for since.
			if (restarts.current === restart) {
				busy.current = false;
			}
		}
	}, [done, news, posts, switching]);

	useFeedEnd({ loadMore, sentinel, waiting: !done && footStatus === "idle" });
	useFeedSpot(root, comeBack.back, sort);
	useKeepFeed({ news, posts, sort, trendingOn });

	const surface = forYou ? "for-you" : "feed";
	// Under 1280px there is no right column: its first card stands in the feed.
	const toolsCard = onboardCard && (
		<AgentOnboardingCard
			className="my-3 xl:hidden"
			welcome={Boolean(welcome)}
		/>
	);

	return (
		<div className="relative" data-swipe-tabs="" ref={root}>
			{/* `relative` keeps the hidden labels of the cards inside the scroll
			    area of the page; without it they add a second scrollbar. */}
			<h1 className="sr-only">Update Night</h1>
			<PullToRefresh disabled={switching} onRefresh={refresh} what="the feed" />
			{welcome && !closedByAccount && (
				<WelcomeBanner picks={welcome.picks} signedIn={Boolean(viewer)} />
			)}
			<TabsWithNewPosts
				authors={newPosts.authors}
				busy={loadingNew}
				count={postRows ? newPosts.count : 0}
				onShow={showNewPosts}
			>
				<SlidingTabs
					active={sort}
					label="Sort the feed"
					onChoose={chooseSort}
					tabs={feedTabs(
						forYouFirst,
						trendingOn,
						signedIn || sort === "following"
					)}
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
						onShown={setAbove}
					/>
				)}

				{!postRows && (
					<PagedTab
						authenticated={signedIn}
						card={toolsCard}
						following={comeBack.following}
						key={`${sort}-${refreshes}`}
						onUnavailable={leaveTrending}
						sort={sort}
						trending={comeBack.trending}
					/>
				)}

				{postRows && (
					<FeedRows
						arrival={arrival}
						authenticated={Boolean(viewer)}
						card={toolsCard}
						done={done}
						issues={issues}
						news={feedNews}
						posts={feedPosts}
						priorityStory={news.items[0]}
						status={footStatus}
						surface={surface}
						switching={switching}
					/>
				)}

				{postRows && !(empty || switching) && (
					<FeedFoot
						done={done}
						nothing={nothing}
						onRetry={loadMore}
						sentinel={sentinel}
						status={footStatus}
					/>
				)}

				{empty && postRows && (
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
