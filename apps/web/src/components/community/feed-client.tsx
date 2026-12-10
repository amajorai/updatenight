"use client";

import type {
	CommunityPost,
	PageResult,
	ShowcaseProject,
} from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { BriefcaseBusiness } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import type { NewsStory } from "@/src/components/news/news-card";
import { apiGet } from "@/src/lib/api";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import {
	appendNew,
	FEED_NEWS_PAGE,
	FEED_POSTS_PAGE,
	mixFeed,
} from "@/src/lib/feed-mix";
import { type FeedSort, feedTabs } from "@/src/lib/feed-sort";
import { nearsEnd, scrollArea, viewTopOf } from "@/src/lib/scroll-area";
import { useViewer } from "@/src/lib/use-viewer";
import { EmptyState } from "./empty-state";
import { FeedNewsCard } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";
import { ForYouFeed } from "./for-you-feed";
import { type ComposerViewer, PostComposer } from "./post-composer";
import { useForYouDefault } from "./use-for-you-default";
import { WelcomeBanner } from "./welcome-banner";

/** Start loading the next page this far before the end of the feed. */
const PRELOAD_MARGIN = "1200px 0px";

type Sort = FeedSort;

/** One stream of the feed (posts or news) and how far it has loaded. */
interface Stream<T> {
	items: T[];
	more: boolean;
	page: number;
}

function firstPage<T>(items: T[], size: number): Stream<T> {
	return { items, more: items.length >= size, page: 1 };
}

function hasMore<T>(result: PageResult<T>, size: number): boolean {
	if (result.items.length < size) {
		return false;
	}
	return result.total > 0 ? result.page * size < result.total : true;
}

const postsPath = (sort: Sort, page: number) =>
	`/api/community/feed?sort=${sort}&limit=${FEED_POSTS_PAGE}&page=${page}`;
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
	projects,
	viewer: serverViewer,
	welcome,
}: {
	/** The server saw the cookie that For you is set: it leads the tabs. */
	forYouFirst: boolean;
	initialPosts: CommunityPost[];
	initialSort: Sort;
	news: NewsStory[];
	projects: ShowcaseProject[];
	/** The signed-in person, or null for a visitor. */
	viewer: ComposerViewer | null;
	/** The banner that says what Update Night is, or null once it is closed. */
	welcome: { picks: DiscoveryEntry[] } | null;
}) {
	const [posts, setPosts] = useState(() =>
		firstPage(initialPosts, FEED_POSTS_PAGE)
	);
	const [news, setNews] = useState(() =>
		firstPage(initialNews, FEED_NEWS_PAGE)
	);
	const [sort, setSort] = useState(initialSort);
	const [switching, setSwitching] = useState(false);
	const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
	// A new number each time switched posts arrive, so they rise in again.
	const [arrival, setArrival] = useState(0);
	// Stories For you already shows over the feed.
	const [forYouStories, setForYouStories] = useState<Set<string>>(
		() => new Set()
	);
	const latest = useRef(initialSort);
	// Set once the person picks a tab, so the default never moves them after.
	const chosen = useRef(false);
	const busy = useRef(false);
	const sentinel = useRef<HTMLDivElement>(null);
	const done = !(posts.more || news.more);
	// The page server does not always see the session: the cookie can belong
	// to the API host alone. The browser session does, so a signed-in person
	// gets the composer and the right banner from it. Until it has loaded,
	// the answer of the server stands and nothing moves.
	const browser = useViewer(Boolean(serverViewer));
	const viewer: ComposerViewer | null =
		serverViewer ??
		(browser.viewer
			? {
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
		setPosts(firstPage(initialPosts, FEED_POSTS_PAGE));
		setNews(firstPage(initialNews, FEED_NEWS_PAGE));
		setSort(initialSort);
		setStatus("idle");
		latest.current = initialSort;
	}, [initialPosts, initialNews, initialSort]);

	/**
	 * Change the sort in place, like the tabs on X: the pill slides, the
	 * address follows, and the posts swap when they arrive, with no full
	 * page reload between. The feed starts again from the top.
	 */
	async function chooseSort(value: string) {
		chosen.current = true;
		const next: Sort = value === "trending" ? "trending" : "recent";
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
				setNews((current) => ({
					items: current.items.slice(0, FEED_NEWS_PAGE),
					more: current.more || current.items.length > FEED_NEWS_PAGE,
					page: 1,
				}));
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
			if (latest.current !== forSort) {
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

	const empty = posts.items.length === 0 && news.items.length === 0;
	const forYou = sort === "trending";
	const surface = forYou ? "for-you" : "feed";
	const feedNews = forYou
		? news.items.filter((story) => !forYouStories.has(story._id))
		: news.items;

	return (
		<div className="relative">
			{/* `relative` keeps the hidden labels of the cards inside the scroll
			    area of the page; without it they add a second scrollbar. */}
			<h1 className="sr-only">Update Night</h1>
			{welcome && !closedByAccount && (
				<WelcomeBanner picks={welcome.picks} signedIn={Boolean(viewer)} />
			)}
			<SlidingTabs
				active={sort}
				label="Sort the feed"
				onChoose={chooseSort}
				tabs={feedTabs(forYouFirst)}
			/>

			{/* On a phone the rows reach a little into the page margin, so the
			    words keep their width beside the pictures. */}
			<div className="-mx-2 mt-5 sm:mx-0">
				{/* Visitors read the feed. Only a signed-in person gets the composer. */}
				{viewer && <PostComposer projects={projects} viewer={viewer} />}

				{forYou && (
					<div className={cn(viewer && "mt-3")}>
						<ForYouFeed
							authenticated={Boolean(viewer)}
							onStories={setForYouStories}
						/>
					</div>
				)}

				<div
					aria-busy={switching || status === "loading" || undefined}
					className={cn(
						"space-y-1 transition-opacity duration-200",
						viewer && "mt-3",
						switching && "opacity-45",
						arrival > 0 && "un-arrive"
					)}
					key={arrival}
				>
					{mixFeed(posts.items, feedNews).map((item) => {
						if (item.kind === "post") {
							return (
								<FeedPostCard
									authenticated={Boolean(viewer)}
									initialPost={item.post}
									key={item.post.id}
									surface={surface}
								/>
							);
						}
						return (
							<FeedNewsCard
								key={`news-${item.story._id}`}
								priority={item.story === news.items[0]}
								story={item.story}
								surface={surface}
							/>
						);
					})}
				</div>

				{!empty && (
					<div
						aria-live="polite"
						className="flex min-h-20 items-center justify-center pt-6 pb-10"
						ref={sentinel}
					>
						{status === "error" && (
							<button
								className="inline-flex h-9 items-center rounded-full bg-frame px-4 text-[13.5px] text-foreground transition-colors hover:bg-frame-hover"
								onClick={loadMore}
								type="button"
							>
								Could not load more. Try again
							</button>
						)}
						{status === "loading" && (
							<span className="flex items-center gap-1.5" role="status">
								<span className="sr-only">Loading more of the feed</span>
								{[0, 1, 2].map((dot) => (
									<span
										aria-hidden="true"
										className="size-1.5 animate-pulse rounded-full bg-foreground/30"
										key={dot}
										style={{ animationDelay: `${dot * 160}ms` }}
									/>
								))}
							</span>
						)}
						{status === "idle" && done && (
							<p className="text-[13.5px] text-foreground/45">
								You're all caught up. More lands every night.
							</p>
						)}
					</div>
				)}

				{empty && (
					<EmptyState
						actionHref="/portfolio"
						actionLabel="Create profile"
						description="Be the first to post."
						icon={BriefcaseBusiness}
						title="No posts yet"
					/>
				)}
			</div>
		</div>
	);
}
