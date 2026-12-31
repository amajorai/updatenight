"use client";

import type { CommunityPost } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import { ArticleCard } from "@/src/components/articles/article-card";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { TimeAgo } from "@/src/components/time-ago";
import { postPagePath } from "@/src/lib/articles";
import { postStatsPath } from "@/src/lib/follows";
import { useCountsOnScreen } from "@/src/lib/live-counts";
import {
	type GoneWhy,
	gonePosts,
	postReplyCounts,
	useLiveState,
} from "@/src/lib/live-state";
import { DoubleTapLike } from "../double-tap-like";
import { useEditedPost } from "../edit-post/edited-posts";
import { PostMedia } from "../photo-grid/post-media";
import { PostBody } from "../post-body";
import { EditedLabel } from "../post-history/edited-label";
import { HeartButton } from "../reactions/heart-button";
import { ReactionChips } from "../reactions/reaction-chips";
import {
	type Reactions,
	usePostReactions,
} from "../reactions/use-post-reactions";
import { HeldNote } from "./held-note";
import {
	type PostLike,
	PostShareButton,
	ReplyLink,
	usePostLike,
	ViewCount,
} from "./post-actions";
import { PostMenu } from "./post-menu";
import { GROUP_LINE, requestReply, THREAD_LINE } from "./thread-model";

/** Who reads the thread: null for a visitor. */
export interface ThreadViewer {
	/** Their public handle; null until they set up a builder profile. */
	handle: string | null;
	/** Their account, which their drafts belong to. */
	id: string;
	image?: string | null;
	name: string;
}

/**
 * How a post sits in a thread: above the focused post, as the focused post,
 * as a direct reply, or as an answer to a reply, one step in.
 */
export type ThreadPostVariant = "ancestor" | "focused" | "reply" | "nested";

const INTERACTIVE = "a, button, summary, input, textarea, [role='menuitem']";

/**
 * A tap on the row, away from its links and buttons and not the end of a
 * text selection, opens the post's page, as on Threads and X.
 */
function useOpenOnTap(href: string, enabled: boolean) {
	const router = useRouter();
	if (!enabled) {
		return;
	}
	return (event: MouseEvent<HTMLElement>) => {
		const target = event.target as Element;
		// A click in a dialog of this row reaches here too, though it is not in it.
		if (!event.currentTarget.contains(target)) {
			return;
		}
		if (target.closest(INTERACTIVE) || window.getSelection()?.toString()) {
			return;
		}
		// An answer sits inside the reply it answers: only the answer opens.
		event.stopPropagation();
		if (event.metaKey || event.ctrlKey) {
			window.open(href, "_blank", "noopener");
			return;
		}
		router.push(href);
	};
}

/** On a page with the composer dock, a reply button brings the dock up. */
function askForReply(post: CommunityPost) {
	return (event: MouseEvent<HTMLAnchorElement>) => {
		event.preventDefault();
		requestReply({ handle: post.author.handle, id: post.id });
	};
}

/** Why a post is not there any more, also when the viewer just deleted it. */
export function useGone(post: CommunityPost): CommunityPost["gone"] {
	return useLiveState(gonePosts, post.id) ?? post.gone;
}

/** The place of a post that was deleted or is hidden, in its thread. */
function GonePost({
	children,
	gone,
	line,
	variant,
}: {
	children?: ReactNode;
	gone: NonNullable<CommunityPost["gone"]>;
	line: boolean;
	variant: ThreadPostVariant;
}) {
	const small = variant === "nested";
	return (
		<div className="flex gap-3">
			<div className="flex shrink-0 flex-col items-center">
				<span
					aria-hidden="true"
					className={cn("rounded-full bg-frame", small ? "size-8" : "size-10")}
				/>
				{line && <span aria-hidden="true" className={THREAD_LINE} />}
			</div>
			<div className={cn("min-w-0 flex-1", line ? "pb-6" : "pb-2")}>
				<p
					className={cn(
						"text-[14px] text-foreground/60",
						small ? "pt-1.5" : "pt-2.5"
					)}
				>
					{gone === "deleted"
						? "This post was deleted."
						: "This post isn't available."}
				</p>
				{children}
			</div>
		</div>
	);
}

function PostHead({
	menu,
	post,
	small,
}: {
	menu: ReactNode;
	post: CommunityPost;
	small: boolean;
}) {
	const person = `/people/${post.author.handle}`;
	return (
		<div
			className={cn(
				"flex min-w-0 items-center gap-1.5 leading-5",
				small ? "text-[14px]" : "text-[15px]"
			)}
		>
			<HoverPreview
				className="truncate font-semibold text-foreground hover:underline"
				href={person}
				target={{ handle: post.author.handle, type: "person" }}
			>
				{post.author.name}
			</HoverPreview>
			<span
				className={cn(
					"min-w-8 shrink-[9999] truncate text-[14px] text-foreground/60",
					small && "max-sm:hidden"
				)}
			>
				@{post.author.handle}
			</span>
			<span aria-hidden="true" className="text-foreground/30">
				·
			</span>
			<Link
				className="shrink-0 rounded-sm text-[14px] text-foreground/60 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
				href={postPagePath(post)}
			>
				<TimeAgo className="cursor-pointer" value={post.createdAt} />
			</Link>
			{menu}
		</div>
	);
}

/** The words of a post, or the card of an article. */
function PostWords({
	focused,
	post,
	small,
}: {
	focused: boolean;
	post: CommunityPost;
	small: boolean;
}) {
	if (post.article) {
		return <ArticleCard article={post.article} className="mt-2" id={post.id} />;
	}
	return (
		<PostBody
			body={post.body}
			className={cn(
				"text-foreground/85 [&_blockquote]:bg-frame",
				focused && "text-[17px] leading-relaxed",
				small && "text-[14.5px]"
			)}
		/>
	);
}

/** The buttons under a post: like, reply, how often it was seen, share. */
function PostButtons({
	inDock,
	like,
	mine,
	post,
	reactions,
}: {
	inDock: boolean;
	like: PostLike;
	mine: boolean;
	post: CommunityPost;
	reactions: Reactions | null;
}) {
	const replyCount = useLiveState(postReplyCounts, post.id) ?? post.replyCount;
	const onScreen = useCountsOnScreen(`post:${post.id}`);
	return (
		<div
			className="mt-2 pointer-coarse:mt-1.5 -ml-1 pointer-coarse:-ml-1.5 flex items-center"
			ref={onScreen}
		>
			<HeartButton like={like} reactions={reactions} />
			<ReplyLink
				count={replyCount}
				href={inDock ? "#reply" : postPagePath(post)}
				onOpen={inDock ? askForReply(post) : undefined}
			/>
			{/* The author's view count goes to the post's stats. */}
			<ViewCount
				count={post.viewCount}
				statsHref={mine ? postStatsPath(post.id) : undefined}
			/>
			<PostShareButton post={post} />
		</div>
	);
}

/**
 * One post in a thread, as Threads shows it: the picture on the left with
 * a thin line down to the next post when they belong together, the name,
 * the words and the buttons on the right. No box: the line and the space
 * hold the thread together. Every post here is a whole post, with likes,
 * replies, sharing and its own page.
 */
export function ThreadPost({
	children,
	line = false,
	onGone,
	post: loaded,
	replyInDock = false,
	replyingTo,
	variant,
	viewer,
}: {
	/** Shown under the buttons, in the same column: the first answers. */
	children?: ReactNode;
	/** Draws the line from the picture down to the next post. */
	line?: boolean;
	/** The post was deleted or reported here. */
	onGone?: (why: GoneWhy) => void;
	post: CommunityPost;
	/**
	 * The page has the composer dock: the reply button answers this post in
	 * the dock instead of opening the post's page. Always so for the focused
	 * post.
	 */
	replyInDock?: boolean;
	/** The handle this answer answers, when it is not the reply above it. */
	replyingTo?: string;
	variant: ThreadPostVariant;
	viewer: ThreadViewer | null;
}) {
	const post = useEditedPost(loaded);
	const href = postPagePath(post);
	const focused = variant === "focused";
	const inDock = focused || replyInDock;
	const small = variant === "nested";
	const like = usePostLike(post, viewer !== null, href);
	const reactions = usePostReactions(
		post,
		viewer !== null,
		href,
		like.likeOnce
	);
	const gone = useGone(post);
	const openOnTap = useOpenOnTap(href, !(focused || gone));
	// A reply's line runs beside its answers and ends with the last of them.
	const group = variant === "reply";

	if (gone) {
		return (
			<GonePost gone={gone} line={line} variant={variant}>
				{children}
			</GonePost>
		);
	}

	const mine = Boolean(viewer?.handle && viewer.handle === post.author.handle);
	// A post that waits for review has no menu, likes or replies.
	const held = Boolean(post.held);
	const body = <PostWords focused={focused} post={post} small={small} />;

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the time is the keyboard's link to the same page
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: a tap on the row is a shortcut to the time's link
		<article
			className={cn("flex gap-3", openOnTap && "cursor-pointer")}
			data-post-id={post.id}
			onClick={openOnTap}
		>
			<div className="flex shrink-0 flex-col items-center">
				<HoverPreview
					aria-label={`View ${post.author.name}'s profile`}
					className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
					href={`/people/${post.author.handle}`}
					target={{ handle: post.author.handle, type: "person" }}
				>
					<UserAvatar
						className={small ? "size-8" : "size-10"}
						name={post.author.name}
					/>
				</HoverPreview>
				{line && (
					<span
						aria-hidden="true"
						className={group ? GROUP_LINE : THREAD_LINE}
					/>
				)}
			</div>
			<div className={cn("min-w-0 flex-1", line && !group ? "pb-5" : "pb-1")}>
				<PostHead
					menu={
						held ? null : (
							<PostMenu
								className="-my-1.5 -mr-1.5 ml-auto"
								mine={mine}
								onGone={onGone ?? (() => undefined)}
								post={post}
							/>
						)
					}
					post={post}
					small={small}
				/>
				<EditedLabel post={post} />
				{replyingTo && (
					<p className="mt-0.5 text-[13px] text-foreground/60 leading-5">
						Replying to{" "}
						<Link
							className="font-medium text-foreground/70 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
							href={`/people/${replyingTo}`}
						>
							@{replyingTo}
						</Link>
					</p>
				)}
				<HeldNote className="mt-2" post={post} />
				{!post.article && (
					<PostMedia
						author={post.author.name}
						body={post.body}
						photos={post.attachments}
					/>
				)}
				{focused ? (
					<DoubleTapLike
						className="mt-1.5"
						disabled={viewer === null || held}
						onLike={like.likeOnce}
					>
						{body}
					</DoubleTapLike>
				) : (
					<div className="mt-1">{body}</div>
				)}
				{post.projectId && (
					<Link
						className="mt-2.5 inline-flex h-8 items-center rounded-full bg-frame px-3.5 font-medium text-[13.5px] outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring"
						href={`/projects/${post.projectId}`}
					>
						View the project
					</Link>
				)}
				{!held && (
					<>
						<PostButtons
							inDock={inDock}
							like={like}
							mine={mine}
							post={post}
							reactions={reactions}
						/>
						<ReactionChips reactions={reactions} />
					</>
				)}
				{children}
			</div>
		</article>
	);
}
