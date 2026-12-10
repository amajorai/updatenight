"use client";

import type { CommunityComment, CommunityPost } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, MessageCircle, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
	CardFeedbackMenu,
	feedbackMotion,
	MoreLikeThisNote,
	useCardFeedback,
} from "@/src/components/card-feedback/card-feedback";
import { TAG } from "@/src/components/gallery/gallery-classes";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { RollingCount } from "@/src/components/motion/rolling-count";
import { TimeAgo } from "@/src/components/time-ago";
import { apiPost } from "@/src/lib/api";
import { postMedia } from "@/src/lib/media";
import { hashtagsOf } from "@/src/lib/post-markdown";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import { AttachmentCarousel } from "./attachment-carousel/attachment-carousel";
import type { CarouselPhoto } from "./attachment-carousel/carousel-geometry";
import {
	FEED_ROW,
	FEED_ROW_HEAD,
	FEED_ROW_MENU,
	FeedReason,
} from "./feed-news-card";
import { FeedReply } from "./feed-reply";
import { PostBody } from "./post-body";

const postTypeLabels: Record<CommunityPost["type"], string> = {
	launch: "Just launched",
	"build-update": "Build update",
	discussion: "Open discussion",
};

/** A post longer than this, in letters or in lines, starts folded. */
const LONG_LETTERS = 560;
const LONG_LINES = 10;

/**
 * A feed post as this card reads it. The photos are optional here: a feed
 * page the service worker stored before posts had photos has none.
 */
type FeedPost = CommunityPost & { attachments?: CarouselPhoto[] };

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

export function FeedPostCard({
	authenticated,
	initialPost,
	reason,
	surface = "feed",
}: {
	authenticated: boolean;
	initialPost: FeedPost;
	/** Why For you shows the post. */
	reason?: string;
	/** Where the row is, for the card actions. */
	surface?: CardFeedbackSurface;
}) {
	const router = useRouter();
	const feedback = useCardFeedback(
		{
			categories: initialPost.tags,
			id: initialPost.id,
			name: initialPost.author.name,
			type: "post",
		},
		surface
	);
	// Its photos, then the YouTube and Vimeo videos its text links to.
	const photos = useMemo(
		() => postMedia(initialPost.attachments ?? [], initialPost.body),
		[initialPost.attachments, initialPost.body]
	);
	const [liked, setLiked] = useState(initialPost.liked);
	const [likeCount, setLikeCount] = useState(initialPost.likeCount);
	const [commentCount, setCommentCount] = useState(initialPost.commentCount);
	const [comments, setComments] = useState<CommunityComment[]>(
		initialPost.comments
	);
	const [replyOpen, setReplyOpen] = useState(false);
	const [reply, setReply] = useState("");
	const [saving, setSaving] = useState(false);
	const [expanded, setExpanded] = useState(false);

	async function toggleLike() {
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}

		// The heart answers the tap at once; the server's count settles it.
		const before = { liked, likeCount };
		setLiked(!liked);
		setLikeCount(likeCount + (liked ? -1 : 1));
		try {
			const result = await apiPost<{ liked: boolean; likeCount: number }>(
				`/api/community/feed/${initialPost.id}/like`
			);
			setLiked(result.liked);
			setLikeCount(result.likeCount);
		} catch (error) {
			setLiked(before.liked);
			setLikeCount(before.likeCount);
			toast.error(error instanceof Error ? error.message : "Could not react.");
		}
	}

	async function submitReply(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const body = reply.trim();
		if (!body || saving) {
			return;
		}
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}

		setSaving(true);
		try {
			const result = await apiPost<{
				comment: CommunityComment;
				commentCount: number;
			}>(`/api/community/feed/${initialPost.id}/comments`, { body });
			setComments((current) => [...current, result.comment].slice(-5));
			setCommentCount(result.commentCount);
			setReply("");
			toast.success("Reply posted");
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not post reply."
			);
		} finally {
			setSaving(false);
		}
	}

	const typeLabel = postTypeLabels[initialPost.type];
	// A hashtag written in the post already shows there, so only the tags
	// that are not in the words get a pill of their own.
	const written = new Set(hashtagsOf(initialPost.body));
	const extraTags = initialPost.tags.filter((tag) => !written.has(tag));

	const long =
		initialPost.body.length > LONG_LETTERS ||
		initialPost.body.split("\n").length > LONG_LINES;
	const folded = long && !expanded;

	function openReplies() {
		// A visitor can read replies; with none to read, the button leads to
		// signing in instead of opening an empty thread.
		if (!authenticated && comments.length === 0) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}
		setReplyOpen((current) => !current);
	}

	if (feedback.gone) {
		return null;
	}

	return (
		<article className={cn(FEED_ROW, feedbackMotion(feedback))}>
			<Link
				aria-label={`View ${initialPost.author.name}'s profile`}
				className="size-10 shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
				href={`/people/${initialPost.author.handle}`}
			>
				<UserAvatar className="size-10" name={initialPost.author.name} />
			</Link>
			<div className="min-w-0 flex-1">
				<FeedReason reason={reason} />
				<div className={FEED_ROW_HEAD}>
					<Link
						className="truncate font-semibold text-foreground hover:underline"
						href={`/people/${initialPost.author.handle}`}
					>
						{initialPost.author.name}
					</Link>
					<span className="min-w-8 shrink-[9999] truncate text-[14px] text-foreground/45">
						@{initialPost.author.handle}
					</span>
					<span aria-hidden="true" className="text-foreground/30">
						·
					</span>
					<TimeAgo
						className="text-[14px] text-foreground/45"
						value={initialPost.createdAt}
					/>
					<CardFeedbackMenu
						className={FEED_ROW_MENU}
						feedback={feedback}
						label={`More for ${initialPost.author.name}'s post`}
					/>
				</div>

				{photos.length > 0 && (
					<div className="mt-2.5 mb-1">
						<AttachmentCarousel
							author={initialPost.author.name}
							photos={photos}
						/>
					</div>
				)}

				<div
					className={cn(
						"relative mt-1",
						folded && "max-h-[13.5rem] overflow-hidden"
					)}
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
				</div>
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

				<div className="mt-2 -ml-2.5 flex items-center gap-1">
					<Button
						aria-pressed={liked}
						className={
							liked
								? "text-rose-600 hover:text-rose-600"
								: "text-foreground/50 hover:text-foreground"
						}
						onClick={toggleLike}
						size="sm"
						variant="ghost"
					>
						<LikeHeart className="size-4" liked={liked} />
						{likeCount > 0 && <RollingCount value={likeCount} />}
						<span className="sr-only">
							{likeCount === 1 ? "like" : "likes"}
						</span>
					</Button>
					<Button
						aria-expanded={replyOpen}
						className="text-foreground/50 hover:text-foreground"
						onClick={openReplies}
						size="sm"
						variant="ghost"
					>
						<MessageCircle className="size-4" />
						{commentCount > 0 && <RollingCount value={commentCount} />}
						<span className="sr-only">
							{commentCount === 1 ? "reply" : "replies"}
						</span>
					</Button>
					<span className="ml-auto text-[12.5px] text-foreground/40">
						{typeLabel}
					</span>
				</div>
				<MoreLikeThisNote className="mt-1" feedback={feedback} />

				{replyOpen && (
					<div className="mt-2 rounded-2xl bg-frame p-3.5">
						{comments.length > 0 && (
							<ul
								className={authenticated ? "space-y-3.5 pb-3.5" : "space-y-3.5"}
							>
								{comments.map((comment) => (
									<FeedReply
										authenticated={authenticated}
										initialReply={comment}
										key={comment.id}
										postAuthor={initialPost.author}
										postId={initialPost.id}
									/>
								))}
							</ul>
						)}
						{authenticated && (
							<form className="flex items-center gap-2" onSubmit={submitReply}>
								<label className="sr-only" htmlFor={`reply-${initialPost.id}`}>
									Write a reply
								</label>
								<input
									className="h-10 min-w-0 flex-1 rounded-full bg-background px-4 text-[14px] outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-foreground/20"
									id={`reply-${initialPost.id}`}
									maxLength={800}
									onChange={(event) => setReply(event.target.value)}
									placeholder="Write a reply"
									value={reply}
								/>
								<Button
									aria-label="Post reply"
									className="rounded-full"
									disabled={!reply.trim() || saving}
									size="icon"
									type="submit"
								>
									<Send className="size-4" />
								</Button>
							</form>
						)}
					</div>
				)}
			</div>
		</article>
	);
}
