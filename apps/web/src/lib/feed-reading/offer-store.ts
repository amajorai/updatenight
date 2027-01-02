"use client";

import { useSyncExternalStore } from "react";

/** The way back to where the reader stopped, while the feed offers it. */
export interface ReadingOffer {
	/** The rows on the way are loading. */
	busy: boolean;
	onClose: () => void;
	onGo: () => void;
}

/**
 * The feed's rows know the offer and the tabs above them show it, in the spot
 * of the new posts pill. One feed shows at a time, so there is one offer.
 */
let offer: ReadingOffer | null = null;
const listeners = new Set<() => void>();

export function setReadingOffer(next: ReadingOffer | null) {
	offer = next;
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useReadingOffer(): ReadingOffer | null {
	return useSyncExternalStore(
		subscribe,
		() => offer,
		() => null
	);
}
