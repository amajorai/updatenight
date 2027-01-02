"use client";

import type { ReactNode } from "react";
import { toast } from "sonner";
import { useAccountFirst } from "@/src/hooks/use-account-first";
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
import { useCountsOnScreen } from "@/src/lib/live-counts";
import { postReplyCounts, useLiveState } from "@/src/lib/live-state";
import { pressedLike, sendLike } from "@/src/lib/send-like";
import type { ShareSubject } from "@/src/lib/share/captions";
import { ActionRow } from "./thread/action-row";
import { ItemSaveButton } from "./thread/item-save-button";
import { ItemShareButton, ReplyLink } from "./thread/post-actions";
import { REPLIES_ID } from "./thread/thread-model";

/**
 * The buttons of a news story or a catalog entry, the same as on a post: the
 * heart with its count, the reply bubble with its count, which opens the
 * replies on the item's own page, share (given a `share` subject) and save.
 * Saved on the server against the story or entry. A story has its save
 * button here; an entry brings its own as `save`, with the folders.
 */
export function ItemActions({
	authenticated,
	href,
	id,
	returnTo = "/",
	save,
	share,
	type,
}: {
	authenticated: boolean;
	/** The item's own page, where its replies are. */
	href: string;
	id: string;
	/** The page this stands on, with the #hash a visitor comes back to. */
	returnTo?: string;
	/** The save button of an entry. */
	save?: ReactNode;
	/** What the share button shares; no button without it. */
	share?: ShareSubject;
	type: ReactionItemType;
}) {
	const accountFirst = useAccountFirst();
	const key = itemReactionKey(type, id);
	const summary = useItemReaction(type, id);
	const liked = summary?.liked ?? false;
	const likeCount = summary?.likeCount ?? 0;
	const sentCount = useLiveState(postReplyCounts, key);
	const replyCount = sentCount ?? summary?.replyCount;
	const onScreen = useCountsOnScreen(key);

	const signUpToLike = () =>
		accountFirst({ do: "like-item", id, type }, { returnTo });

	async function toggleLike() {
		if (!authenticated) {
			signUpToLike();
			return;
		}
		// The heart answers the tap at once; the server's count settles it.
		const before = itemReactionOf(key) ?? { liked, likeCount, replyCount: 0 };
		const pressed = pressedLike(before);
		setItemReaction(key, { ...before, ...pressed });
		try {
			await sendLike(
				`${itemReactionPath(type, id)}/like`,
				before,
				pressed.liked,
				(saved) =>
					setItemReaction(key, {
						...(itemReactionOf(key) ?? before),
						liked: saved.liked,
						likeCount: saved.likeCount,
					})
			);
		} catch (error) {
			// The session ended, or was not known yet at the tap.
			if (error instanceof ApiError && error.status === 401) {
				signUpToLike();
				return;
			}
			toast.error(problemText(error, "Could not save your like. Try again."));
		}
	}

	return (
		<ActionRow
			comment={
				<ReplyLink
					count={replyCount}
					href={`${href}#${REPLIES_ID}`}
					onOpen={() => recordSignal("open", { id, type })}
				/>
			}
			like={{ likeCount: summary?.likeCount, liked, toggle: toggleLike }}
			ref={onScreen}
			save={
				type === "news" ? (
					<ItemSaveButton
						authenticated={authenticated}
						id={id}
						noun="story"
						returnTo={returnTo}
						type="news"
					/>
				) : (
					save
				)
			}
			send={share && <ItemShareButton subject={share} />}
		/>
	);
}
