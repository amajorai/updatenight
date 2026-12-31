"use client";

import type { CommunityPost } from "@updatenight/types";
import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { Eye } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, type MouseEvent, useMemo } from "react";
import { toast } from "sonner";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { RollingCount } from "@/src/components/motion/rolling-count";
import { PageShare } from "@/src/components/share/page-share";
import { problemText } from "@/src/lib/api-error";
import { postPagePath } from "@/src/lib/articles";
import { compactCount } from "@/src/lib/home-rail-data";
import { likeLabel } from "@/src/lib/like-label";
import { postLikes, useLiveState } from "@/src/lib/live-state";
import { pressedLike, sendLike } from "@/src/lib/send-like";
import type { ShareSubject } from "@/src/lib/share/captions";
import { postShareSubject } from "@/src/lib/share/subjects";
import { ReplyIcon, ShareIcon } from "./action-icons";
import { loginHref, postExcerpt } from "./thread-model";

/**
 * A button under a post, a reply or a feed row (like, reply, share): close
 * to its neighbour, and a finger tall on a touch screen.
 */
export const POST_ACTION = "h-7 px-1 pointer-coarse:h-11 pointer-coarse:px-1.5";

/**
 * The line those buttons stand on. It starts a button's padding to the left,
 * so the first icon lines up with the text above it.
 */
export const ROW_ACTIONS =
	"mt-2.5 -ml-1 pointer-coarse:mt-2 pointer-coarse:-ml-1.5 flex items-center";

export const QUIET = "text-foreground/60 hover:text-foreground";

/**
 * The heart of a post: it answers the tap at once and the server's count
 * settles it. A visitor is sent to sign in, back to `returnTo`.
 */
export function usePostLike(
	post: Pick<CommunityPost, "id" | "likeCount" | "liked">,
	authenticated: boolean,
	returnTo: string
) {
	const router = useRouter();
	// The like set in this tab wins over a page Back replays from before it,
	// and every copy of the post (feed row, thread, profile) shows it.
	const live = useLiveState(postLikes, post.id);
	const liked = live?.liked ?? post.liked;
	const likeCount = live?.likeCount ?? post.likeCount;

	async function toggle() {
		if (!authenticated) {
			router.push(loginHref(returnTo));
			return;
		}
		const before = { liked, likeCount };
		const pressed = pressedLike(before);
		postLikes.set(post.id, pressed);
		try {
			await sendLike(
				`/api/community/feed/${post.id}/like`,
				before,
				pressed.liked,
				(saved) =>
					postLikes.set(post.id, {
						liked: saved.liked,
						likeCount: saved.likeCount,
					})
			);
		} catch (error) {
			toast.error(problemText(error, "Could not save your like. Try again."));
		}
	}

	/** A double tap only ever likes; taking it back stays on the heart. */
	function likeOnce() {
		if (!liked) {
			toggle();
		}
	}

	return { liked, likeCount, likeOnce, toggle };
}

export type PostLike = ReturnType<typeof usePostLike>;

/** The heart. A press likes, unless the parts around it take the press over. */
export function LikeButton({
	className,
	like,
	...props
}: { like: PostLike } & ComponentProps<"button">) {
	return (
		<button
			aria-label={likeLabel(like.likeCount)}
			aria-pressed={like.liked}
			className={cn(
				buttonVariants({ size: "sm", variant: "ghost" }),
				POST_ACTION,
				like.liked ? "text-rose-600 hover:text-rose-600" : QUIET,
				className
			)}
			onClick={like.toggle}
			{...props}
			type="button"
		>
			<LikeHeart className="size-4" liked={like.liked} />
			<RollingCount value={like.likeCount} />
		</button>
	);
}

/** The speech bubble with the reply count; it opens where the replies are. */
export function ReplyLink({
	count,
	href,
	onOpen,
}: {
	/** Left out while it is not known yet, so it does not roll up from zero. */
	count?: number;
	href: string;
	onOpen?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
	return (
		<Link
			className={cn(
				buttonVariants({ size: "sm", variant: "ghost" }),
				POST_ACTION,
				QUIET
			)}
			href={href}
			onClick={onOpen}
		>
			<ReplyIcon className="size-4" />
			{count !== undefined && <RollingCount value={count} />}
			<span className="sr-only">
				{count === 1 ? "reply" : "replies"}, open the thread
			</span>
		</Link>
	);
}

/**
 * The eye with how often the post's page was opened. For a visitor it is
 * not a button: it sits in the row of the buttons with their size and
 * colour, and only once there is a view. For the post's author it is the
 * way to the post's stats (`statsHref`), shown from the first day on.
 */
export function ViewCount({
	count,
	statsHref,
}: {
	count?: number;
	/** The author's own post: the eye opens its stats. */
	statsHref?: string;
}) {
	const views = count && count > 0 ? count : 0;
	const label = `${views} ${views === 1 ? "view" : "views"}`;
	const face = (
		<>
			<Eye aria-hidden="true" className="size-4" />
			{views > 0 && <span className="tabular-nums">{compactCount(views)}</span>}
		</>
	);
	if (statsHref) {
		return (
			<Link
				className={cn(
					buttonVariants({ size: "sm", variant: "ghost" }),
					POST_ACTION,
					QUIET,
					"shrink-0"
				)}
				href={statsHref}
				title={`${label}. See the post's stats`}
			>
				{face}
				<span className="sr-only">{label}, see the post's stats</span>
			</Link>
		);
	}
	if (views === 0) {
		return null;
	}
	return (
		<span
			className={cn(
				"inline-flex h-8 shrink-0 select-none items-center gap-1 whitespace-nowrap font-medium text-foreground/60 text-sm",
				POST_ACTION
			)}
			title={label}
		>
			{face}
			<span className="sr-only">{views === 1 ? "view" : "views"}</span>
		</span>
	);
}

/**
 * The paper plane of a row's share menu, quiet like the buttons beside it,
 * and their size: the same clear edge, and a box of its own (`flex`), so no
 * line of text under it lifts it above the heart and the bubble.
 */
const SHARE_TRIGGER = {
	trigger: (
		<>
			<ShareIcon className="size-4" />
			<span className="sr-only">Share</span>
		</>
	),
	triggerClassName: cn(
		"flex h-8 border border-transparent bg-transparent px-3 font-normal text-foreground/60 hover:bg-muted hover:text-foreground dark:hover:bg-muted/50",
		POST_ACTION
	),
};

/** Share a post or a reply: its own page, with the words as the text. */
export function PostShareButton({
	post,
}: {
	post: Pick<CommunityPost, "article" | "author" | "body" | "id">;
}) {
	const { article, author, body, id } = post;
	const excerpt = article?.title ?? postExcerpt(body, 120);
	const studio = useMemo(
		() => postShareSubject({ article, author, body, id }),
		[article, author, body, id]
	);
	return (
		<PageShare
			align="start"
			kind="post"
			path={postPagePath(post)}
			studio={studio}
			text={
				excerpt
					? `"${excerpt}" ${post.author.name} on Update Night`
					: `${post.author.name} on Update Night`
			}
			title={`${post.author.name} on Update Night`}
			{...SHARE_TRIGGER}
		/>
	);
}

/**
 * Share a news story or another item from its row: the menu with the
 * item's links, led by "Share image" for its card and captions.
 */
export function ItemShareButton({ subject }: { subject: ShareSubject }) {
	return (
		<PageShare
			align="start"
			kind={subject.kind}
			path={subject.path}
			studio={subject}
			title={subject.title}
			{...SHARE_TRIGGER}
		/>
	);
}
