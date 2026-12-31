"use client";

import type {
	ArticleCard,
	CommunityPost,
	PostThreadResult,
} from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { BackButton } from "@/src/components/back-button";
import { HeartButton } from "@/src/components/community/reactions/heart-button";
import { ReactionChips } from "@/src/components/community/reactions/reaction-chips";
import { usePostReactions } from "@/src/components/community/reactions/use-post-reactions";
import { HeldNote } from "@/src/components/community/thread/held-note";
import {
	PostShareButton,
	ReplyLink,
	ROW_ACTIONS,
	usePostLike,
	ViewCount,
} from "@/src/components/community/thread/post-actions";
import { PostMenu } from "@/src/components/community/thread/post-menu";
import { requestReply } from "@/src/components/community/thread/thread-model";
import type { ThreadViewer } from "@/src/components/community/thread/thread-post";
import { ThreadReplies } from "@/src/components/community/thread/thread-replies";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { TimeAgo } from "@/src/components/time-ago";
import { articleEditPath, articlePath, readingTime } from "@/src/lib/articles";
import { postStatsPath } from "@/src/lib/follows";
import { leavePost } from "@/src/lib/leave-post";
import { useCountsOnScreen } from "@/src/lib/live-counts";
import { gonePosts, postReplyCounts, useLiveState } from "@/src/lib/live-state";
import { ArticleCover } from "./article-image";

/** Who wrote it and when, with how long it takes to read. */
function Byline({
	article,
	post,
}: {
	article: ArticleCard;
	post: CommunityPost;
}) {
	const { author } = post;
	const person = `/people/${author.handle}`;
	return (
		<div className="mt-5 flex min-w-0 items-center gap-3">
			<HoverPreview
				aria-label={`View ${author.name}'s profile`}
				className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
				href={person}
				target={{ handle: author.handle, type: "person" }}
			>
				<UserAvatar className="size-10" name={author.name} />
			</HoverPreview>
			<div className="min-w-0 leading-5">
				<div className="flex min-w-0 items-center gap-1.5 text-[15px]">
					<HoverPreview
						className="truncate font-semibold text-foreground hover:underline"
						href={person}
						target={{ handle: author.handle, type: "person" }}
					>
						{author.name}
					</HoverPreview>
					<span className="min-w-8 shrink-[9999] truncate text-[14px] text-foreground/60">
						@{author.handle}
					</span>
				</div>
				<p className="flex flex-wrap items-center gap-x-1.5 text-[13.5px] text-foreground/60">
					<TimeAgo value={post.createdAt} />
					<span aria-hidden="true">·</span>
					<span>{readingTime(article.readingMinutes)}</span>
					{article.editedAt && (
						<>
							<span aria-hidden="true">·</span>
							<span>
								Edited <TimeAgo value={article.editedAt} />
							</span>
						</>
					)}
				</p>
			</div>
		</div>
	);
}

/** Under the text: like, reply, how often it was seen, share. */
function ArticleButtons({
	mine,
	post,
	signedIn,
}: {
	mine: boolean;
	post: CommunityPost;
	signedIn: boolean;
}) {
	const path = articlePath(post.id);
	const like = usePostLike(post, signedIn, path);
	const reactions = usePostReactions(post, signedIn, path, like.likeOnce);
	const replyCount = useLiveState(postReplyCounts, post.id) ?? post.replyCount;
	const onScreen = useCountsOnScreen(`post:${post.id}`);
	return (
		<>
			<div className={cn(ROW_ACTIONS, "mt-7")} ref={onScreen}>
				<HeartButton like={like} reactions={reactions} />
				<ReplyLink
					count={replyCount}
					href="#reply"
					onOpen={(event) => {
						event.preventDefault();
						requestReply({ handle: post.author.handle, id: post.id });
					}}
				/>
				<ViewCount
					count={post.viewCount}
					statsHref={mine ? postStatsPath(post.id) : undefined}
				/>
				<PostShareButton post={post} />
			</div>
			<ReactionChips reactions={reactions} />
		</>
	);
}

/**
 * The page of an article: the cover, the title and the text in one column,
 * then what a post has: likes, replies, views and sharing, and the thread.
 * One that waits for review has none of these, and only its author gets it.
 */
export function ArticleView({
	article,
	children,
	result,
	viewer,
}: {
	article: ArticleCard;
	/** The text of the article. */
	children: ReactNode;
	result: PostThreadResult;
	viewer: ThreadViewer | null;
}) {
	const router = useRouter();
	const { post } = result;
	const path = articlePath(post.id);
	const gone = useLiveState(gonePosts, post.id);
	const mine = Boolean(viewer?.handle && viewer.handle === post.author.handle);
	const held = Boolean(post.held);
	const canChange = !(gone || held);

	return (
		<div className="flex min-h-full flex-col">
			<div className="mb-4 flex items-center gap-2">
				<BackButton fallback="/" />
				<p className="font-semibold text-[17px] text-foreground">Article</p>
				<div className="ml-auto flex items-center gap-1">
					{mine && canChange && (
						<Link
							className={pillClass(false)}
							href={articleEditPath(post.id)}
							prefetch={false}
						>
							<Pencil aria-hidden="true" className="size-3.5" />
							Edit
						</Link>
					)}
					{canChange && (
						<PostMenu
							mine={mine}
							onGone={() => leavePost(router, { above: "/", path })}
							post={post}
						/>
					)}
				</div>
			</div>
			{gone ? (
				<p className="rounded-2xl bg-frame px-5 py-10 text-center text-[14px] text-foreground/60">
					{gone === "deleted"
						? "This article was deleted."
						: "This article isn't available."}
				</p>
			) : (
				<article className="w-full max-w-[680px]">
					{article.cover && (
						<ArticleCover
							className="mb-6 rounded-2xl"
							priority
							sizes="(min-width: 768px) 680px, 100vw"
							src={article.cover}
						/>
					)}
					<h1 className="text-balance break-words font-semibold text-[28px] text-foreground leading-tight tracking-[-0.015em] sm:text-[36px]">
						{article.title}
					</h1>
					<Byline article={article} post={post} />
					<HeldNote className="mt-5" post={post} />
					<div className="mt-7">{children}</div>
					{!held && (
						<ArticleButtons
							mine={mine}
							post={post}
							signedIn={viewer !== null}
						/>
					)}
				</article>
			)}
			{!held && (
				<ThreadReplies
					closed={Boolean(gone)}
					count={post.replyCount}
					initial={result.replies}
					place={{
						focused: {
							handle: post.author.handle,
							id: post.id,
							isReply: false,
						},
						kind: "post",
					}}
					returnTo={path}
					source={{ id: post.id, kind: "post" }}
					viewer={viewer}
				/>
			)}
		</div>
	);
}
