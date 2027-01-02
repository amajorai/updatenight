import type {
	CommunityPost,
	PostReaction,
	ReactionCount,
} from "@updatenight/types";
import type { MyAlerts } from "@updatenight/types/alerts";
import type { MySocialLinks } from "@updatenight/types/social-links";
import { useSyncExternalStore } from "react";
import type { MyNewsletter } from "@/src/lib/newsletter";
import type { LikeState } from "@/src/lib/send-like";

/**
 * What the viewer changed in this tab (a like, a save, a join), by id. Back
 * and Forward replay the page the router kept from before the change, and a
 * feed row or a card elsewhere still carries the old value; every copy reads
 * this first, so all of them show the change. A reload starts it empty and
 * the server's answer is fresh again.
 */
export interface LiveState<T> {
	get: (id: string) => T | undefined;
	reset: () => void;
	/** What the viewer just did. */
	set: (id: string, value: T) => void;
	/** Everything set here, the same map until something changes. */
	snapshot: () => ReadonlyMap<string, T>;
	subscribe: (listener: () => void) => () => void;
	/** What the server says now; it does not count as the viewer's change. */
	sync: (id: string, value: T) => void;
	/** When the viewer last changed `id` here, if they did. */
	touchedAt: (id: string) => number | undefined;
}

const all: LiveState<unknown>[] = [];

/** Forgets what every viewer changed here; on sign-out, for the next one. */
export function forgetLiveState() {
	for (const state of all) {
		state.reset();
	}
}

export function createLiveState<T>(): LiveState<T> {
	const values = new Map<string, T>();
	const touched = new Map<string, number>();
	const listeners = new Set<() => void>();
	let copy: ReadonlyMap<string, T> | null = null;
	const notify = () => {
		copy = null;
		for (const listener of listeners) {
			listener();
		}
	};
	const state: LiveState<T> = {
		get: (id) => values.get(id),
		reset: () => {
			values.clear();
			touched.clear();
			notify();
		},
		set: (id, value) => {
			touched.set(id, Date.now());
			values.set(id, value);
			notify();
		},
		snapshot: () => {
			copy ??= new Map(values);
			return copy;
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		sync: (id, value) => {
			values.set(id, value);
			notify();
		},
		touchedAt: (id) => touched.get(id),
	};
	all.push(state as LiveState<unknown>);
	return state;
}

/** The value the viewer last set for `id` in this tab, if any. */
export function useLiveState<T>(
	state: LiveState<T>,
	id: string
): T | undefined {
	return useSyncExternalStore(
		state.subscribe,
		() => state.get(id),
		() => undefined
	);
}

const NOTHING: ReadonlyMap<string, never> = new Map<string, never>();

/** Everything the viewer set in this tab, by id, for a list to choose from. */
export function useAllLiveState<T>(
	state: LiveState<T>
): ReadonlyMap<string, T> {
	return useSyncExternalStore(state.subscribe, state.snapshot, () => NOTHING);
}

/**
 * Likes on community posts and replies, by post id. `liked` is there once
 * the viewer tapped the heart here; a live count alone does not know it.
 */
export const postLikes = createLiveState<{
	liked?: boolean;
	likeCount: number;
}>();

/** The reactions under a post or reply after the viewer pressed one, by post id. */
export const postReactions = createLiveState<PostReaction[]>();

/**
 * The reactions of a post as the live counts last gave them, by post id: the
 * same for everybody, so they do not say which are the viewer's. Null from a
 * press of the viewer until the server counts it.
 */
export const reactionCounts = createLiveState<ReactionCount[] | null>();

/** Shows the viewer's own change to the reactions of a post. */
export function showReactions(id: string, reactions: PostReaction[]) {
	postReactions.set(id, reactions);
	reactionCounts.sync(id, null);
}

/**
 * "Allow reactions" of a post as its author last set it here, by post id. A
 * reply follows the post that starts its thread.
 */
export const reactionSwitches = createLiveState<boolean>();

/**
 * The reply count of a post or reply after the viewer answered under it
 * here, or as the live counts last gave it, by post id; for a news story or
 * a catalog entry by "news:<id>" or "entry:<id>". It counts every reply
 * under the row, at any depth.
 */
export const postReplyCounts = createLiveState<number>();

/** Moves a post's reply count, never below none. */
export function moveReplyCount(id: string, from: number, change: 1 | -1) {
	const now = postReplyCounts.get(id) ?? from;
	postReplyCounts.set(id, Math.max(0, now + change));
}

/**
 * The replies the viewer sent on a thread's page, in the order sent, by the
 * thread ("post:<id>", or "<itemType>:<id>" for a story or an entry).
 */
export const sentReplies = createLiveState<CommunityPost[]>();

/** Why a post is not there for the viewer: they deleted it, or reported it. */
export type GoneWhy = NonNullable<CommunityPost["gone"]>;

/**
 * Posts and replies the viewer deleted ("deleted") or reported
 * ("unavailable") here, by post id.
 */
export const gonePosts = createLiveState<GoneWhy>();

/** Whether a catalog entry is in the viewer's saves, by entry id. */
export const entrySaves = createLiveState<{
	collectionIds: string[];
	saved: boolean;
	saveId: string | null;
}>();

/** Whether a post or a news story is saved, by "post:<id>" or "news:<id>". */
export const itemSaves = createLiveState<boolean>();

/** The viewer's own digest settings, under "me". */
export const myNewsletter = createLiveState<MyNewsletter>();

/** The viewer's own Telegram and browser alert settings, under "me". */
export const myAlerts = createLiveState<MyAlerts>();

/** The viewer's own linked accounts, under "me". */
export const mySocialLinks = createLiveState<MySocialLinks>();

/**
 * The viewer's vote on a launch, by launch id: what the page showed before it
 * (`from`) and what holds now. Read it with `voteShown`.
 */
export const launchVotes = createLiveState<{
	from: LikeState;
	vote: LikeState;
}>();

/** Whether the viewer joined an event, and its count, by event id. */
export const eventJoins = createLiveState<{
	joined: boolean;
	participantCount: number;
}>();
