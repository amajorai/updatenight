import { useEffect, useSyncExternalStore } from "react";
import { apiGet } from "@/src/lib/api";

/** The automatic feed rows people can like and reply to. */
export type ReactionItemType = "news" | "entry";

export interface ItemReactionSummary {
	likeCount: number;
	liked: boolean;
	replyCount: number;
}

/** A row nobody liked or answered yet: the API leaves it out. */
const UNTOUCHED: ItemReactionSummary = {
	replyCount: 0,
	liked: false,
	likeCount: 0,
};

/** As many rows as the API answers about in one request. */
const BATCH = 60;

const known = new Map<string, ItemReactionSummary>();
const touched = new Map<string, number>();
const waiting = new Set<string>();
const asked = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

export function itemReactionKey(type: ReactionItemType, id: string): string {
	return `${type}:${id}`;
}

export function itemReactionPath(type: ReactionItemType, id: string): string {
	return `/api/community/items/${type}/${id}`;
}

function notify() {
	for (const listener of listeners) {
		listener();
	}
}

async function askFor(keys: string[]) {
	try {
		const result = await apiGet<{
			items: Record<string, ItemReactionSummary>;
		}>(
			`/api/community/items/reactions?ids=${encodeURIComponent(keys.join(","))}`
		);
		for (const key of keys) {
			// A like or reply made while the counts were on their way wins.
			if (!known.has(key)) {
				known.set(key, result.items[key] ?? UNTOUCHED);
			}
		}
		notify();
	} catch {
		// Asked again when the row next comes on screen.
		for (const key of keys) {
			asked.delete(key);
		}
	}
}

function flush() {
	timer = null;
	const keys = [...waiting];
	waiting.clear();
	for (let start = 0; start < keys.length; start += BATCH) {
		askFor(keys.slice(start, start + BATCH));
	}
}

/**
 * Asks for the counts of a row. Rows that ask in the same moment, a feed
 * page, share one request.
 */
export function requestItemReaction(key: string) {
	if (known.has(key) || asked.has(key)) {
		return;
	}
	asked.add(key);
	waiting.add(key);
	timer ??= setTimeout(flush, 30);
}

/** Puts what the viewer just did in place for every copy of the row. */
export function setItemReaction(key: string, summary: ItemReactionSummary) {
	touched.set(key, Date.now());
	known.set(key, summary);
	notify();
}

/** Puts a live count in place; it does not count as the viewer's change. */
export function syncItemReaction(key: string, summary: ItemReactionSummary) {
	known.set(key, summary);
	notify();
}

/** When the viewer last changed the row here, if they did. */
export function itemTouchedAt(key: string): number | undefined {
	return touched.get(key);
}

export function itemReactionOf(key: string): ItemReactionSummary | undefined {
	return known.get(key);
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** The like and reply counts of a news story or catalog entry in the feed. */
export function useItemReaction(
	type: ReactionItemType,
	id: string
): ItemReactionSummary | undefined {
	const key = itemReactionKey(type, id);
	useEffect(() => {
		requestItemReaction(key);
	}, [key]);
	return useSyncExternalStore(
		subscribe,
		() => known.get(key),
		() => undefined
	);
}

/** Forgets every count; for tests. */
export function resetItemReactions() {
	known.clear();
	touched.clear();
	waiting.clear();
	asked.clear();
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
}
