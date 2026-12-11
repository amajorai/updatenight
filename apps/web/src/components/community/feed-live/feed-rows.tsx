"use client";

import type { CommunityPost } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import type { RefObject } from "react";
import type { NewsStory } from "@/src/components/news/news-card";
import { mixFeed } from "@/src/lib/feed-mix";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import { FeedNewsCard } from "../feed-news-card";
import { FeedPostCard } from "../feed-post-card";
import { FeedSkeleton } from "./feed-skeleton";

export type FeedStatus = "idle" | "loading" | "error";

/**
 * The rows of the feed: its posts with a story after every two. While the
 * sort switches, skeleton rows stand in their place until the posts arrive.
 */
export function FeedRows({
	arrival,
	authenticated,
	news,
	posts,
	priorityStory,
	spaced,
	status,
	surface,
	switching,
}: {
	/** A new number each time switched posts arrive, so they rise in again. */
	arrival: number;
	authenticated: boolean;
	news: NewsStory[];
	posts: CommunityPost[];
	/** The story whose picture may be the largest paint of the page. */
	priorityStory: NewsStory | undefined;
	/** Room above the rows, under the composer. */
	spaced: boolean;
	status: FeedStatus;
	surface: CardFeedbackSurface;
	switching: boolean;
}) {
	if (switching) {
		return (
			<FeedSkeleton
				className={cn(spaced && "mt-3")}
				label="Loading the feed"
				rows={3}
			/>
		);
	}
	return (
		<div
			aria-busy={status === "loading" || undefined}
			className={cn("space-y-1", spaced && "mt-3", arrival > 0 && "un-arrive")}
			key={arrival}
		>
			{mixFeed(posts, news).map((item) =>
				item.kind === "post" ? (
					<FeedPostCard
						authenticated={authenticated}
						initialPost={item.post}
						key={item.post.id}
						surface={surface}
					/>
				) : (
					<FeedNewsCard
						authenticated={authenticated}
						key={`news-${item.story._id}`}
						priority={item.story === priorityStory}
						story={item.story}
						surface={surface}
					/>
				)
			)}
		</div>
	);
}

/**
 * The end of the feed, watched to load the next page: the rows on their way,
 * a retry when a page failed, or word that everything is read.
 */
export function FeedFoot({
	done,
	onRetry,
	sentinel,
	status,
}: {
	done: boolean;
	onRetry: () => void;
	sentinel: RefObject<HTMLDivElement | null>;
	status: FeedStatus;
}) {
	return (
		<div
			aria-live="polite"
			className={cn(
				"flex min-h-20 items-center justify-center pb-10",
				status === "loading" ? "pt-1" : "pt-6"
			)}
			ref={sentinel}
		>
			{status === "error" && (
				<button
					className="inline-flex min-h-11 items-center rounded-full bg-frame px-4 text-[13.5px] text-foreground transition-colors hover:bg-frame-hover"
					onClick={onRetry}
					type="button"
				>
					Could not load more. Try again
				</button>
			)}
			{status === "loading" && (
				<FeedSkeleton label="Loading more of the feed" rows={2} />
			)}
			{status === "idle" && done && (
				<p className="text-[13.5px] text-foreground/45">
					You're all caught up. More lands every night.
				</p>
			)}
		</div>
	);
}
