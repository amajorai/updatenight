"use client";

import type { CommunityAuthor } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { RollingCount } from "@/src/components/motion/rolling-count";
import { apiPost } from "@/src/lib/api";
import { recordSignal } from "@/src/lib/for-you-signals";
import {
	itemReactionKey,
	itemReactionOf,
	itemReactionPath,
	type ReactionItemType,
	setItemReaction,
	useItemReaction,
} from "@/src/lib/item-reactions";
import {
	PostRepliesPanel,
	PostRepliesSheet,
	useRepliesInSheet,
} from "./post-replies";
import { usePostThread } from "./use-post-thread";

/**
 * A button under a feed row (like, reply), for posts, stories and entries
 * alike: close to its neighbour, and a finger tall on a touch screen.
 */
export const ROW_ACTION =
	"px-2 pointer-coarse:h-11 pointer-coarse:min-w-10 pointer-coarse:px-3";

/**
 * The line those buttons stand on. It starts a button's padding to the left,
 * so the first icon lines up with the text above it.
 */
export const ROW_ACTIONS = "mt-2 -ml-2 pointer-coarse:-ml-3 flex items-center";

const LOGIN_HREF = `/login?redirect=${encodeURIComponent("/")}`;

interface ItemActionsProps {
	authenticated: boolean;
	/** Who the row is from: the outlet of a story, the entry itself. */
	author: CommunityAuthor;
	id: string;
	/** What the row is about, for the reply sheet's name. */
	title: string;
	type: ReactionItemType;
}

/**
 * The replies of a row, mounted on the first open and kept after, so a
 * half-written reply survives closing the panel.
 */
function ItemThread({
	authenticated,
	author,
	id,
	inSheet,
	onClose,
	open,
	title,
	type,
}: ItemActionsProps & {
	inSheet: boolean;
	onClose: () => void;
	open: boolean;
}) {
	const key = itemReactionKey(type, id);
	const thread = usePostThread({
		authenticated,
		base: itemReactionPath(type, id),
		fresh: true,
		post: {
			commentCount: itemReactionOf(key)?.commentCount ?? 0,
			comments: [],
			id,
		},
	});
	const { count, load } = thread;
	const fetchAll = useRef(thread.fetchAll);
	fetchAll.current = thread.fetchAll;

	// Each open loads the thread once; a failed load waits for the next open.
	useEffect(() => {
		if (open) {
			fetchAll.current();
		}
	}, [open]);

	// The thread's count, once loaded or answered, is the row's count.
	useEffect(() => {
		if (load !== "done") {
			return;
		}
		const current = itemReactionOf(key);
		if (current && current.commentCount !== count) {
			setItemReaction(key, { ...current, commentCount: count });
		}
	}, [count, key, load]);

	if (!open) {
		return null;
	}
	const props = {
		authenticated,
		loginHref: LOGIN_HREF,
		postAuthor: author,
		postId: `${type}-${id}`,
		thread,
	};
	if (inSheet) {
		return (
			<PostRepliesSheet
				{...props}
				label={`Replies to ${title}`}
				onClose={onClose}
			/>
		);
	}
	return <PostRepliesPanel {...props} />;
}

/**
 * Like and reply on a news story or a catalog entry in the feed, as on a
 * post: the heart with its count, the reply bubble with its count, the
 * replies under the row on a wide screen and in a sheet on a phone. Saved on
 * the server against the story or entry.
 */
export function ItemActions(props: ItemActionsProps) {
	const { authenticated, id, type } = props;
	const router = useRouter();
	const key = itemReactionKey(type, id);
	const summary = useItemReaction(type, id);
	const inSheet = useRepliesInSheet();
	const [started, setStarted] = useState(false);
	const [open, setOpen] = useState(false);
	const liked = summary?.liked ?? false;
	const likeCount = summary?.likeCount ?? 0;
	const commentCount = summary?.commentCount ?? 0;

	async function toggleLike() {
		if (!authenticated) {
			router.push(LOGIN_HREF);
			return;
		}
		// The heart answers the tap at once; the server's count settles it.
		const before = itemReactionOf(key);
		const base = before ?? { commentCount, liked, likeCount };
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
			toast.error(error instanceof Error ? error.message : "Could not react.");
		}
	}

	function openReplies() {
		// A visitor can read replies; with none to read, the button leads to
		// signing in instead of opening an empty thread.
		if (!authenticated && commentCount === 0) {
			router.push(LOGIN_HREF);
			return;
		}
		recordSignal("open", { id, type });
		setStarted(true);
		setOpen((current) => (inSheet ? true : !current));
	}

	return (
		// Over the row's link, so the buttons and the replies take their own taps.
		<div className="relative z-[1]">
			<div className={ROW_ACTIONS}>
				<Button
					aria-pressed={liked}
					className={cn(
						ROW_ACTION,
						liked
							? "text-rose-600 hover:text-rose-600"
							: "text-foreground/50 hover:text-foreground"
					)}
					onClick={toggleLike}
					size="sm"
					variant="ghost"
				>
					<LikeHeart className="size-4" liked={liked} />
					{likeCount > 0 && <RollingCount value={likeCount} />}
					<span className="sr-only">{likeCount === 1 ? "like" : "likes"}</span>
				</Button>
				<Button
					aria-expanded={open}
					aria-haspopup={inSheet ? "dialog" : undefined}
					className={cn(ROW_ACTION, "text-foreground/50 hover:text-foreground")}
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
			</div>
			{started && (
				<ItemThread
					{...props}
					inSheet={inSheet}
					onClose={() => setOpen(false)}
					open={open}
				/>
			)}
		</div>
	);
}
