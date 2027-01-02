"use client";

import type { CommunityPost, PostReaction } from "@updatenight/types";
import { toast } from "sonner";
import { useAccountFirst } from "@/src/hooks/use-account-first";
import { problemText } from "@/src/lib/api-error";
import {
	postReactions,
	reactionCounts,
	reactionSwitches,
	showReactions,
	useLiveState,
} from "@/src/lib/live-state";
import {
	isLikeEmoji,
	sendReaction,
	whyNoRoom,
	withLiveCounts,
	withReaction,
} from "@/src/lib/post-reactions";

/** The reactions of one post, and what the viewer can do with them. */
export interface Reactions {
	/** Adds one from the full picker; one the viewer has already stays. */
	add: (emoji: string) => void;
	list: PostReaction[];
	postId: string;
	/** Adds a reaction, or takes it back when the viewer has it. */
	toggle: (emoji: string) => void;
}

const NONE: PostReaction[] = [];

/**
 * The reactions of a post, or null while its author has them off. A reply
 * follows the post that starts its thread. A press shows at once and the
 * server settles it; what others choose arrives with the live counts. A
 * visitor signs up first, and it is added after.
 */
export function usePostReactions(
	post: Pick<CommunityPost, "id" | "reactions" | "rootId">,
	authenticated: boolean,
	returnTo: string,
	likeOnce: () => void
): Reactions | null {
	const accountFirst = useAccountFirst();
	const { id } = post;
	const switched = useLiveState(reactionSwitches, post.rootId ?? id);
	const pressed = useLiveState(postReactions, id);
	const counts = useLiveState(reactionCounts, id);
	const loaded = post.reactions ?? NONE;

	if (!(switched ?? post.reactions !== undefined)) {
		return null;
	}

	async function press(emoji: string, wanted?: boolean) {
		if (!authenticated) {
			accountFirst({ do: "react", emoji, id }, { returnTo });
			return;
		}
		const before = withLiveCounts(
			postReactions.get(id) ?? loaded,
			reactionCounts.get(id)
		);
		const mine = before.some((one) => one.mine && one.emoji === emoji);
		const on = wanted ?? !mine;
		if (on === mine) {
			return;
		}
		const refusal = on ? whyNoRoom(before, emoji) : null;
		if (refusal) {
			toast.error(refusal);
			return;
		}
		const show = (reactions: PostReaction[]) => showReactions(id, reactions);
		show(withReaction(before, emoji, on));
		try {
			await sendReaction({ before, emoji, on, postId: id, show });
		} catch (error) {
			toast.error(
				problemText(error, "Could not save your reaction. Try again.")
			);
		}
	}

	return {
		add: (emoji) => {
			if (isLikeEmoji(emoji)) {
				likeOnce();
			} else {
				press(emoji, true);
			}
		},
		list: withLiveCounts(pressed ?? loaded, counts),
		postId: id,
		toggle: (emoji) => press(emoji),
	};
}
