"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { RollingCount } from "@/src/components/motion/rolling-count";
import { apiPost } from "@/src/lib/api";
import { ApiError, problemText } from "@/src/lib/api-error";
import { recordSignal } from "@/src/lib/for-you-signals";
import {
	itemReactionKey,
	itemReactionOf,
	itemReactionPath,
	type ReactionItemType,
	setItemReaction,
	useItemReaction,
} from "@/src/lib/item-reactions";
import { likeLabel } from "@/src/lib/like-label";
import { useCountsOnScreen } from "@/src/lib/live-counts";
import { postReplyCounts, useLiveState } from "@/src/lib/live-state";
import type { ShareSubject } from "@/src/lib/share/captions";
import {
	ItemShareButton,
	POST_ACTION,
	ReplyLink,
	ROW_ACTIONS,
} from "./thread/post-actions";
import { loginHref, REPLIES_ID } from "./thread/thread-model";

/**
 * Like and reply on a news story or a catalog entry, as on a post: the
 * heart with its count, and the reply bubble with its count, which opens
 * the replies on the item's own page. Saved on the server against the
 * story or entry. Given a `share` subject, a share button follows; `end`
 * stands last in the row (Save, on a tool).
 */
export function ItemActions({
	authenticated,
	end,
	href,
	id,
	returnTo = "/",
	share,
	type,
}: {
	authenticated: boolean;
	/** What stands at the end of the row, after the share button. */
	end?: ReactNode;
	/** The item's own page, where its replies are. */
	href: string;
	id: string;
	/** Where a visitor comes back to after signing in to like. */
	returnTo?: string;
	/** What the share button shares; no button without it. */
	share?: ShareSubject;
	type: ReactionItemType;
}) {
	const router = useRouter();
	const key = itemReactionKey(type, id);
	const summary = useItemReaction(type, id);
	const liked = summary?.liked ?? false;
	const likeCount = summary?.likeCount ?? 0;
	const sentCount = useLiveState(postReplyCounts, key);
	const replyCount = sentCount ?? summary?.replyCount;
	const onScreen = useCountsOnScreen(key);

	async function toggleLike() {
		if (!authenticated) {
			router.push(loginHref(returnTo));
			return;
		}
		// The heart answers the tap at once; the server's count settles it.
		const before = itemReactionOf(key);
		const base = before ?? { liked, likeCount, replyCount: 0 };
		setItemReaction(key, {
			...base,
			liked: !base.liked,
			likeCount: Math.max(0, base.likeCount + (base.liked ? -1 : 1)),
		});
		try {
			const result = await apiPost<{ liked: boolean; likeCount: number }>(
				`${itemReactionPath(type, id)}/like`
			);
			setItemReaction(key, {
				...(itemReactionOf(key) ?? base),
				liked: result.liked,
				likeCount: result.likeCount,
			});
		} catch (error) {
			setItemReaction(key, {
				...(itemReactionOf(key) ?? base),
				liked: base.liked,
				likeCount: base.likeCount,
			});
			// The session ended, or was not known yet at the tap.
			if (error instanceof ApiError && error.status === 401) {
				router.push(loginHref(returnTo));
				return;
			}
			toast.error(problemText(error, "Could not save your like. Try again."));
		}
	}

	return (
		// Over the row's link, so the buttons take their own taps; with the
		// share menu open, over the reply bar and the tab bar too.
		<div
			className={cn("relative z-[1] has-[details[open]]:z-50", ROW_ACTIONS)}
			ref={onScreen}
		>
			<button
				aria-label={likeLabel(likeCount)}
				aria-pressed={liked}
				className={cn(
					buttonVariants({ size: "sm", variant: "ghost" }),
					POST_ACTION,
					liked
						? "text-rose-600 hover:text-rose-600"
						: "text-foreground/50 hover:text-foreground"
				)}
				onClick={toggleLike}
				type="button"
			>
				<LikeHeart className="size-4" liked={liked} />
				{summary && <RollingCount value={likeCount} />}
			</button>
			<ReplyLink
				count={replyCount}
				href={`${href}#${REPLIES_ID}`}
				onOpen={() => recordSignal("open", { id, type })}
			/>
			{share && <ItemShareButton subject={share} />}
			{end}
		</div>
	);
}
