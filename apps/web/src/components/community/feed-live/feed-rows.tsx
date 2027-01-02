"use client";

import type { CommunityPost } from "@updatenight/types";
import type { IssueSummary } from "@updatenight/types/newsletter";
import { cn } from "@updatenight/ui/lib/utils";
import { Fragment, type ReactNode, type RefObject } from "react";
import type { NewsStory } from "@/src/components/news/news-card";
import { type FeedItem, mixFeed, withIssues } from "@/src/lib/feed-mix";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import { FeedIssueCard } from "../feed-issue-card";
import { FeedNewsCard } from "../feed-news-card";
import { FeedPostCard } from "../feed-post-card";
import { useHiddenRows, useReadingGap } from "../feed-reading/reading-context";
import { ReadingRow } from "../feed-reading/reading-row";
import { FeedSkeleton } from "./feed-skeleton";

export type FeedStatus = "idle" | "loading" | "error";

function rowKey(
	item: FeedItem<CommunityPost, NewsStory, IssueSummary>
): string {
	if (item.kind === "post") {
		return item.post.id;
	}
	return item.kind === "news"
		? `news-${item.story._id}`
		: `issue-${item.issue.id}`;
}

/** The card of the page itself comes after this many rows of the feed. */
const ROWS_BEFORE_CARD = 3;

/**
 * The rows of the feed: its posts with a story after every two, and the
 * newsletter issues sent lately. While the sort switches, skeleton rows stand
 * in their place until the posts arrive.
 */
export function FeedRows({
	arrival,
	authenticated,
	card,
	done,
	issues,
	news,
	posts,
	priorityStory,
	status,
	surface,
	switching,
}: {
	/** A new number each time switched posts arrive, so they rise in again. */
	arrival: number;
	authenticated: boolean;
	/** A card of the page itself, after the third row or at the end. */
	card?: ReactNode;
	/** Everything is loaded: no page comes after these rows. */
	done: boolean;
	/** Newsletter issues sent lately, newest first. */
	issues: IssueSummary[];
	news: NewsStory[];
	posts: CommunityPost[];
	/** The story whose picture may be the largest paint of the page. */
	priorityStory: NewsStory | undefined;
	status: FeedStatus;
	surface: CardFeedbackSurface;
	switching: boolean;
}) {
	const hidden = useHiddenRows();
	if (switching) {
		return <FeedSkeleton label="Loading the feed" rows={3} />;
	}
	const mixed = withIssues(mixFeed(posts, news), issues, done);
	// The list below goes on from here: no stories without their posts.
	const end = mixed.findIndex(
		(item) => item.kind === "post" && hidden?.has(`post-${item.post.id}`)
	);
	const items = end < 0 ? mixed : mixed.slice(0, end);
	const cardAt = Math.min(ROWS_BEFORE_CARD, items.length) - 1;
	return (
		<div
			aria-busy={status === "loading" || undefined}
			className={cn("space-y-1", arrival > 0 && "un-arrive")}
			key={arrival}
		>
			{items.length === 0 && card}
			{items.map((item, index) => (
				<Fragment key={rowKey(item)}>
					{item.kind === "post" && (
						<ReadingRow rowKey={`post-${item.post.id}`}>
							<FeedPostCard
								authenticated={authenticated}
								initialPost={item.post}
								surface={surface}
							/>
						</ReadingRow>
					)}
					{item.kind === "news" && (
						<FeedNewsCard
							authenticated={authenticated}
							priority={item.story === priorityStory}
							story={item.story}
							surface={surface}
						/>
					)}
					{item.kind === "issue" && <FeedIssueCard issue={item.issue} />}
					{index === cardAt && card}
				</Fragment>
			))}
		</div>
	);
}

/**
 * The end of the feed, watched to load the next page: the rows on their way,
 * a retry when a page failed, or word that everything is read. Over the rows
 * of a place far down (feed-reading/) it is the row that fills the gap between,
 * and it goes once the gap is closed.
 */
export function FeedFoot({
	done,
	nothing = false,
	onRetry,
	sentinel,
	status,
}: {
	done: boolean;
	/** No row is there: the first page is what failed. */
	nothing?: boolean;
	onRetry: () => void;
	sentinel: RefObject<HTMLDivElement | null>;
	status: FeedStatus;
}) {
	const gap = useReadingGap();
	if (gap && !gap.open) {
		return null;
	}
	const load = () => {
		gap?.hold();
		onRetry();
	};
	return (
		<div
			aria-live="polite"
			className={cn(
				"flex min-h-20 items-center justify-center pb-10",
				status === "loading" ? "pt-1" : "pt-6"
			)}
			// A new box while the gap is open, so nothing watches it any more:
			// the posts between load by a tap, not by scrolling.
			key={gap ? "gap" : "end"}
			ref={gap ? undefined : sentinel}
		>
			{status === "error" && (
				<button
					className="inline-flex min-h-11 items-center rounded-full bg-frame px-4 text-[13.5px] text-foreground transition-colors hover:bg-frame-hover"
					onClick={load}
					type="button"
				>
					{nothing
						? "The feed could not load. Try again"
						: "Could not load more. Try again"}
				</button>
			)}
			{status === "loading" && (
				<FeedSkeleton label="Loading more of the feed" rows={2} />
			)}
			{status === "idle" && gap && (
				<button
					className="inline-flex min-h-11 items-center rounded-full bg-frame px-4 text-[13.5px] text-foreground transition-colors hover:bg-frame-hover"
					onClick={load}
					type="button"
				>
					Show the posts in between
				</button>
			)}
			{status === "idle" && done && !gap && (
				<p className="text-[13.5px] text-foreground/60">
					You're all caught up. More lands every night.
				</p>
			)}
		</div>
	);
}
