"use client";

import type { CommunityPost } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ArticleCard } from "@/src/components/articles/article-card";
import {
	CardFeedbackMenu,
	feedbackMotion,
	MoreLikeThisNote,
	useCardFeedback,
} from "@/src/components/card-feedback/card-feedback";
import { TAG } from "@/src/components/gallery/gallery-classes";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { TimeAgo } from "@/src/components/time-ago";
import { postPagePath } from "@/src/lib/articles";
import { postStatsPath } from "@/src/lib/follows";
import { recordSignal, useCardSignals } from "@/src/lib/for-you-signals";
import { useCountsOnScreen } from "@/src/lib/live-counts";
import { gonePosts, postReplyCounts, useLiveState } from "@/src/lib/live-state";
import { isOwnHandle, useOwnHandle } from "@/src/lib/own-handle";
import { hashtagsOf } from "@/src/lib/post-markdown";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import { DoubleTapLike } from "./double-tap-like";
import { useEditedPost } from "./edit-post/edited-posts";
import { FEED_ROW_MENU } from "./feed-news-card";
import { FEED_ROW, FEED_ROW_HEAD } from "./feed-row-classes";
import { FeedTopReply } from "./feed-top-reply";
import { HideDeleted } from "./hide-deleted";
import { PostMedia } from "./photo-grid/post-media";
import { PostBody } from "./post-body";
import { EditedLabel } from "./post-history/edited-label";
import { POST_TYPE_LABELS } from "./post-type-labels";
import { HeartButton } from "./reactions/heart-button";
import { ReactionChips } from "./reactions/reaction-chips";
import { usePostReactions } from "./reactions/use-post-reactions";
import {
	ReplyLink,
	ROW_ACTIONS,
	usePostLike,
	ViewCount,
} from "./thread/post-actions";
import { PostMenu } from "./thread/post-menu";

/** A post longer than this, in letters or in lines, starts folded. */
const LONG_LETTERS = 560;
const LONG_LINES = 10;

/** A feed post as this card reads it. */
type FeedPost = CommunityPost & {
	/** The reply the feed shows under the post; older pages have none. */
	topReply?: CommunityPost | null;
};

/** The tags of a post that its words do not already show. */
function PostTags({ tags }: { tags: string[] }) {
	if (tags.length === 0) {
		return null;
	}
	return (
		<div className="mt-2.5 flex flex-wrap gap-1.5">
			{tags.map((tag) => (
				<span className={TAG} key={tag}>
					#{tag}
				</span>
			))}
		</div>
	);
}

/**
 * The menu of the row. Nobody reports or hides their own post: that one has the
 * same menu as on its own page.
 */
function RowMenu({
	feedback,
	mine,
	post,
	reason,
}: {
	feedback: ReturnType<typeof useCardFeedback>;
	mine: boolean;
	post: FeedPost;
	reason?: string;
}) {
	if (mine) {
		return (
			<PostMenu
				className={FEED_ROW_MENU}
				mine
				onGone={() => undefined}
				post={post}
			/>
		);
	}
	const noun = post.article ? "article" : "post";
	return (
		<CardFeedbackMenu
			className={FEED_ROW_MENU}
			feedback={feedback}
			label={`More for ${post.author.name}'s ${noun}`}
			reason={reason}
			report={{ noun, targetId: post.id, targetType: "post" }}
		/>
	);
}

interface FeedPostCardProps {
	authenticated: boolean;
	initialPost: FeedPost;
	/** Why For you shows the post, said in the row's menu. */
	reason?: string;
	/** Where the row is, for the card actions. */
	surface?: CardFeedbackSurface;
}

/** One post of a feed; nothing once the viewer deleted or reported it. */
export function FeedPostCard(props: FeedPostCardProps) {
	return (
		<HideDeleted postId={props.initialPost.id}>
			<PostCard {...props} />
		</HideDeleted>
	);
}

function PostCard({
	authenticated,
	initialPost: loaded,
	reason,
	surface = "feed",
}: FeedPostCardProps) {
	const initialPost = useEditedPost(loaded);
	const feedback = useCardFeedback(
		{
			categories: initialPost.tags,
			id: initialPost.id,
			name: initialPost.author.name,
			type: "post",
		},
		surface
	);
	const signals = useCardSignals({ id: initialPost.id, type: "post" });
	const like = usePostLike(initialPost, authenticated, "/");
	const reactions = usePostReactions(
		initialPost,
		authenticated,
		"/",
		like.likeOnce
	);
	// The author's own post: its eye opens the post's stats.
	const mine = isOwnHandle(useOwnHandle(), initialPost.author.handle);
	const [expanded, setExpanded] = useState(false);
	const path = postPagePath(initialPost);
	const replyCount =
		useLiveState(postReplyCounts, initialPost.id) ?? initialPost.replyCount;
	const onScreen = useCountsOnScreen(`post:${initialPost.id}`);
	const loadedReply = initialPost.topReply ?? null;
	const replyGone = useLiveState(gonePosts, loadedReply?.id ?? "");
	const topReply = replyGone ? null : loadedReply;

	const { article } = initialPost;
	const typeLabel = article ? "Article" : POST_TYPE_LABELS[initialPost.type];
	// A hashtag written in the post already shows there, so only the tags
	// that are not in the words get a pill of their own.
	const written = new Set(hashtagsOf(initialPost.body));
	const extraTags = initialPost.tags.filter((tag) => !written.has(tag));

	const long =
		!article &&
		(initialPost.body.length > LONG_LETTERS ||
			initialPost.body.split("\n").length > LONG_LINES);
	const folded = long && !expanded;

	if (feedback.gone) {
		return null;
	}

	return (
		<article
			className={cn(FEED_ROW, "flex-col gap-0", feedbackMotion(feedback))}
			data-hold-menu=""
			onClickCapture={signals.onClickCapture}
			ref={signals.ref}
		>
			<div className="flex gap-3">
				<div className="flex shrink-0 flex-col items-center">
					<HoverPreview
						aria-label={`View ${initialPost.author.name}'s profile`}
						className="size-10 shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
						href={`/people/${initialPost.author.handle}`}
						target={{ handle: initialPost.author.handle, type: "person" }}
					>
						<UserAvatar className="size-10" name={initialPost.author.name} />
					</HoverPreview>
					{topReply && (
						<span
							aria-hidden="true"
							className="mt-1.5 w-0.5 flex-1 rounded-full bg-foreground/12"
						/>
					)}
				</div>
				<div className="min-w-0 flex-1">
					<div className={FEED_ROW_HEAD}>
						<HoverPreview
							className="truncate font-semibold text-foreground hover:underline"
							href={`/people/${initialPost.author.handle}`}
							target={{ handle: initialPost.author.handle, type: "person" }}
						>
							{initialPost.author.name}
						</HoverPreview>
						<span className="min-w-8 shrink-[9999] truncate text-[14px] text-foreground/60">
							@{initialPost.author.handle}
						</span>
						<span aria-hidden="true" className="text-foreground/30">
							·
						</span>
						<Link
							className="shrink-0 rounded-sm text-[14px] text-foreground/60 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
							href={path}
						>
							<TimeAgo
								className="cursor-pointer"
								value={initialPost.createdAt}
							/>
						</Link>
						<RowMenu
							feedback={feedback}
							mine={mine}
							post={initialPost}
							reason={reason}
						/>
					</div>
					<EditedLabel post={initialPost} />

					{!article && (
						<PostMedia
							author={initialPost.author.name}
							body={initialPost.body}
							photos={initialPost.attachments}
						/>
					)}

					{article ? (
						<ArticleCard
							article={article}
							className="mt-2"
							id={initialPost.id}
						/>
					) : (
						<DoubleTapLike
							className={cn(
								"mt-1",
								folded && "max-h-[13.5rem] overflow-hidden"
							)}
							disabled={!authenticated}
							onLike={like.likeOnce}
						>
							<PostBody
								body={initialPost.body}
								className="text-foreground/85 [&_blockquote]:bg-frame"
							/>
							{folded && (
								<div
									aria-hidden="true"
									className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-background to-transparent"
								/>
							)}
						</DoubleTapLike>
					)}
					{long && (
						<button
							aria-expanded={!folded}
							className="mt-1.5 rounded-full font-medium text-[14px] text-foreground/75 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
							onClick={() => setExpanded((current) => !current)}
							type="button"
						>
							{folded ? "Show more" : "Show less"}
						</button>
					)}

					{initialPost.projectId && (
						<Link
							className="un-more-out mt-2.5 inline-flex h-8 items-center gap-1 rounded-full bg-frame px-3.5 font-medium text-[13.5px] outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring"
							href={`/projects/${initialPost.projectId}`}
						>
							View the project <ArrowUpRight className="size-3.5" />
						</Link>
					)}

					<PostTags tags={extraTags} />

					<div className={ROW_ACTIONS} ref={onScreen}>
						<HeartButton like={like} reactions={reactions} />
						<ReplyLink
							count={replyCount}
							href={path}
							onOpen={() =>
								recordSignal("open", { id: initialPost.id, type: "post" })
							}
						/>
						<ViewCount
							count={initialPost.viewCount}
							statsHref={mine ? postStatsPath(initialPost.id) : undefined}
						/>
						<span className="ml-auto text-[12.5px] text-foreground/60">
							{typeLabel}
						</span>
					</div>
					<ReactionChips reactions={reactions} />
					<MoreLikeThisNote className="mt-1" feedback={feedback} />
				</div>
			</div>
			{topReply && <FeedTopReply href={path} reply={topReply} />}
		</article>
	);
}
