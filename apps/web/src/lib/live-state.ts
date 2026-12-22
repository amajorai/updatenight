import type { CommunityPost } from "@updatenight/types";
import type { MyAlerts } from "@updatenight/types/alerts";
import { useSyncExternalStore } from "react";
import type { MyNewsletter } from "@/src/lib/newsletter";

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
	set: (id: string, value: T) => void;
	subscribe: (listener: () => void) => () => void;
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
	const listeners = new Set<() => void>();
	const notify = () => {
		for (const listener of listeners) {
			listener();
		}
	};
	const state: LiveState<T> = {
		get: (id) => values.get(id),
		reset: () => {
			values.clear();
			notify();
		},
		set: (id, value) => {
			values.set(id, value);
			notify();
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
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

/** Likes on community posts and replies, by post id. */
export const postLikes = createLiveState<{
	liked: boolean;
	likeCount: number;
}>();

/**
 * The reply count of a post or reply after the viewer answered under it
 * here, by post id. It counts every reply under the post, at any depth.
 */
export const postReplyCounts = createLiveState<number>();

/**
 * The replies the viewer sent on a thread's page, in the order sent, by the
 * thread ("post:<id>", or "<itemType>:<id>" for a story or an entry).
 */
export const sentReplies = createLiveState<CommunityPost[]>();

/** Posts and replies the viewer deleted here, by post id. */
export const deletedPosts = createLiveState<"deleted">();

/** Whether a catalog entry is in the viewer's library, by entry id. */
export const entrySaves = createLiveState<{
	collectionIds: string[];
	saved: boolean;
	saveId: string | null;
}>();

/** The viewer's own digest settings, under "me". */
export const myNewsletter = createLiveState<MyNewsletter>();

/** The viewer's own Telegram and browser alert settings, under "me". */
export const myAlerts = createLiveState<MyAlerts>();

/** Whether the viewer joined an event, and its count, by event id. */
export const eventJoins = createLiveState<{
	joined: boolean;
	participantCount: number;
}>();
