import type {
	FollowState,
	FollowTargetKind,
	PostReaction,
} from "@updatenight/types";
import { forgetKeptPagesAction } from "@/src/actions/kept-pages";
import { fetchSaveStatus, toggleSave } from "@/src/actions/save-actions";
import { showServerSave } from "@/src/components/save-popover-status";
import { apiGet, apiPost, apiPut } from "@/src/lib/api";
import { announceFollow, followApiPath } from "@/src/lib/follows";
import {
	type ItemReactionSummary,
	itemReactionKey,
	itemReactionPath,
	setItemReaction,
} from "@/src/lib/item-reactions";
import { itemSaveKey, sendItemSave } from "@/src/lib/item-saves";
import { postLikes, postReactions } from "@/src/lib/live-state";
import { warmSavedItemsWhenIdle } from "@/src/lib/offline/saved-warm";
import type { PendingAction } from "@/src/lib/pending-action";
import type { OpenAction } from "@/src/lib/pending-open";
import { sendReaction } from "@/src/lib/post-reactions";
import { withVia } from "@/src/lib/post-via";
import type { LikeState } from "@/src/lib/send-like";

/** An action the server takes as it is, with nothing left to write. */
export type SendAction = Exclude<PendingAction, OpenAction>;

/** The Library kept for Back shows the change. */
function forgetLists() {
	forgetKeptPagesAction().catch(() => undefined);
}

async function saveEntry(id: string): Promise<"done" | "limit"> {
	// Saved already, on an older account: its folders stay as they are.
	const before = await fetchSaveStatus(id);
	const status = before.saved
		? before
		: await toggleSave({ action: "save", collectionIds: [], entryId: id });
	if (status.error === "limit") {
		return "limit";
	}
	if (status.error) {
		throw new Error(status.error);
	}
	showServerSave(id, status);
	warmSavedItemsWhenIdle(true);
	forgetLists();
	return "done";
}

async function likeItem(type: "entry" | "news", id: string) {
	await apiPost<LikeState>(`${itemReactionPath(type, id)}/like`, {
		liked: true,
	});
	// The row may have read its counts before the like: read them after it.
	const key = itemReactionKey(type, id);
	const { items } = await apiGet<{
		items: Record<string, ItemReactionSummary>;
	}>(`/api/community/items/reactions?ids=${encodeURIComponent(key)}`);
	const summary = items[key];
	if (summary) {
		setItemReaction(key, summary);
	}
}

async function likePost(id: string) {
	const { liked, likeCount } = await apiPost<LikeState>(
		`/api/community/feed/${id}/like`,
		{ liked: true }
	);
	postLikes.set(id, { liked, likeCount });
}

async function react(id: string, emoji: string) {
	let saved: PostReaction[] | null = null;
	await sendReaction({
		before: [],
		emoji,
		on: true,
		postId: id,
		show: (reactions) => {
			saved = reactions;
		},
	});
	if (saved) {
		postReactions.set(id, saved);
	}
}

async function follow(kind: FollowTargetKind, key: string) {
	const path = followApiPath(kind, key);
	const state = await apiPut<FollowState>(
		kind === "person" ? withVia(path, key) : path
	);
	announceFollow(kind, key, state);
	forgetLists();
}

/**
 * Does one action for the person who just signed in, and shows it on every
 * copy of the thing on the page. "limit" when the plan has no save left;
 * throws when the server does not take it.
 * Each request says what is wanted ("liked"), never "the other way round", so
 * an account that did it before keeps it.
 */
export async function runPendingAction(
	action: SendAction,
	refresh: () => void
): Promise<"done" | "limit"> {
	switch (action.do) {
		case "follow":
			await follow(action.kind, action.key);
			break;
		case "like-item":
			await likeItem(action.type, action.id);
			break;
		case "like-post":
			await likePost(action.id);
			break;
		case "react":
			await react(action.id, action.emoji);
			break;
		case "save-entry":
			return saveEntry(action.id);
		case "save-item":
			await sendItemSave(itemSaveKey(action.type, action.id), true);
			forgetLists();
			break;
		default:
			await apiPost(`/api/launches/${action.id}/like`, { liked: true });
			// The list knows the count from before it, and how many voted since.
			refresh();
	}
	return "done";
}
