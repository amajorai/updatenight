"use client";

import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { BriefcaseBusiness } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import type { NewsStory } from "@/src/components/news/news-card";
import { apiGet } from "@/src/lib/api";
import { mixFeed } from "@/src/lib/feed-mix";
import { EmptyState } from "./empty-state";
import { FeedNewsCard, FeedNewsDigest } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";
import { type ComposerViewer, PostComposer } from "./post-composer";

const sortOptions = [
	{ href: "/?sort=recent", label: "Recent", value: "recent" },
	{ href: "/?sort=trending", label: "For you", value: "trending" },
] as const;

export function FeedClient({
	initialPosts,
	initialSort,
	news,
	projects,
	viewer,
}: {
	initialPosts: CommunityPost[];
	initialSort: "recent" | "trending";
	news: NewsStory[];
	projects: ShowcaseProject[];
	/** The signed-in person, or null for a visitor. */
	viewer: ComposerViewer | null;
}) {
	const [posts, setPosts] = useState(initialPosts);
	const [sort, setSort] = useState(initialSort);
	const [switching, setSwitching] = useState(false);
	// A new number each time switched posts arrive, so they rise in again.
	const [arrival, setArrival] = useState(0);
	const latest = useRef(initialSort);

	useEffect(() => {
		setPosts(initialPosts);
		setSort(initialSort);
		latest.current = initialSort;
	}, [initialPosts, initialSort]);

	/**
	 * Change the sort in place, like the tabs on X: the pill slides, the
	 * address follows, and the posts swap when they arrive, with no full
	 * page reload between.
	 */
	async function chooseSort(value: string) {
		const next = value === "trending" ? "trending" : "recent";
		latest.current = next;
		setSort(next);
		setSwitching(true);
		window.history.replaceState(null, "", `/?sort=${next}`);
		try {
			const page = await apiGet<{ items: CommunityPost[] }>(
				`/api/community/feed?sort=${next}&limit=20`
			);
			if (latest.current === next) {
				setPosts(page.items);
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

	return (
		<div className="relative mx-auto max-w-[640px]">
			{/* `relative` keeps the hidden labels of the cards inside the scroll
			    area of the page; without it they add a second scrollbar. */}
			<h1 className="sr-only">Update Night</h1>
			<SlidingTabs
				active={sort}
				label="Sort the feed"
				onChoose={chooseSort}
				tabs={sortOptions}
			/>

			{/* On a phone the rows reach a little into the page margin, so the
			    words keep their width beside the pictures. */}
			<div className="-mx-2 mt-5 sm:mx-0">
				{/* Visitors read the feed. Only a signed-in person gets the composer. */}
				{viewer && <PostComposer projects={projects} viewer={viewer} />}

				<div
					aria-busy={switching || undefined}
					className={cn(
						"space-y-1 transition-opacity duration-200",
						viewer && "mt-3",
						switching && "opacity-45",
						arrival > 0 && "un-arrive"
					)}
					key={arrival}
				>
					{mixFeed(posts, news).map((item) => {
						if (item.kind === "post") {
							return (
								<FeedPostCard
									authenticated={Boolean(viewer)}
									initialPost={item.post}
									key={item.post.id}
								/>
							);
						}
						if (item.kind === "digest") {
							return (
								<FeedNewsDigest
									key={`digest-${item.stories[0]?._id}`}
									stories={item.stories}
								/>
							);
						}
						return (
							<FeedNewsCard
								key={`news-${item.story._id}`}
								priority={item.story === news[0]}
								story={item.story}
							/>
						);
					})}
				</div>
				{posts.length === 0 && news.length === 0 && (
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
