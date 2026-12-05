"use client";

import type { CommunityAuthor, CommunityComment } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { Heart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { TimeAgo } from "@/src/components/time-ago";
import { apiPost } from "@/src/lib/api";

/** The small solid label after the name of a reply by the post's author. */
export const AUTHOR_BADGE =
	"inline-flex h-[18px] shrink-0 items-center rounded-full bg-foreground px-1.5 font-semibold text-[10.5px] text-background leading-none tracking-[0.01em]";

/**
 * The post author's photo with a small heart on its corner, as on Threads and
 * Instagram, under a reply the author liked.
 */
export function AuthorLikedMark({ author }: { author: CommunityAuthor }) {
	return (
		<span
			aria-label={`Liked by ${author.name}, the author`}
			className="relative inline-flex size-[18px] shrink-0"
			role="img"
			title={`Liked by ${author.name}`}
		>
			<UserAvatar className="size-[18px]" name={author.name} />
			<span
				aria-hidden="true"
				className="absolute -right-1 -bottom-1 flex size-3 items-center justify-center rounded-full bg-frame"
			>
				<Heart className="size-2 fill-rose-500 text-rose-500" />
			</span>
		</span>
	);
}

export function FeedReply({
	authenticated,
	initialReply,
	postAuthor,
	postId,
}: {
	authenticated: boolean;
	initialReply: CommunityComment;
	postAuthor: CommunityAuthor;
	postId: string;
}) {
	const router = useRouter();
	const reply = initialReply;
	const [liked, setLiked] = useState(Boolean(reply.liked));
	const [likeCount, setLikeCount] = useState(reply.likeCount ?? 0);
	const [authorLiked, setAuthorLiked] = useState(Boolean(reply.authorLiked));

	async function toggleLike() {
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}

		// The heart answers the tap at once; the server's answer settles it.
		const before = { authorLiked, liked, likeCount };
		setLiked(!liked);
		setLikeCount(likeCount + (liked ? -1 : 1));
		try {
			const result = await apiPost<{
				authorLiked: boolean;
				liked: boolean;
				likeCount: number;
			}>(`/api/community/feed/${postId}/comments/${reply.id}/like`);
			setLiked(result.liked);
			setLikeCount(result.likeCount);
			setAuthorLiked(result.authorLiked);
		} catch (error) {
			setLiked(before.liked);
			setLikeCount(before.likeCount);
			setAuthorLiked(before.authorLiked);
			toast.error(error instanceof Error ? error.message : "Could not react.");
		}
	}

	const profile = `/people/${reply.author.handle}`;

	return (
		<li className="flex gap-2.5">
			<Link
				aria-label={`View ${reply.author.name}'s profile`}
				className="size-7 shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
				href={profile}
			>
				<UserAvatar className="size-7" name={reply.author.name} />
			</Link>
			<div className="min-w-0 flex-1">
				{/* On a narrow screen the time moves to its own line, so the name
				    and the badge stay whole. */}
				<p className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13.5px] leading-5">
					<span className="flex min-w-0 max-w-full items-center gap-1.5">
						<Link
							className="truncate font-semibold text-foreground hover:underline"
							href={profile}
						>
							{reply.author.name}
						</Link>
						{reply.byAuthor && <span className={AUTHOR_BADGE}>Author</span>}
					</span>
					<TimeAgo
						className="shrink-0 text-[12.5px] text-foreground/45"
						value={reply.createdAt}
					/>
				</p>
				<p className="whitespace-pre-wrap break-words text-[14px] text-foreground/75 leading-relaxed">
					{reply.body}
				</p>
				{authorLiked && (
					<p className="mt-1.5 flex">
						<AuthorLikedMark author={postAuthor} />
					</p>
				)}
			</div>
			<button
				aria-label={liked ? "Unlike reply" : "Like reply"}
				aria-pressed={liked}
				className={cn(
					"-mt-0.5 -mr-1 flex w-8 shrink-0 flex-col items-center gap-0.5 self-start rounded-full py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
					liked
						? "text-rose-600"
						: "text-foreground/40 hover:text-foreground/70"
				)}
				onClick={toggleLike}
				type="button"
			>
				<LikeHeart className="size-3.5" liked={liked} />
				<span className="min-h-3.5 text-[11.5px] tabular-nums leading-none">
					{likeCount > 0 ? likeCount : ""}
				</span>
			</button>
		</li>
	);
}
