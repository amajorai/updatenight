"use client";

import { useSyncExternalStore } from "react";

/** Where the open composer stands: at the foot of the page, or in a dialog. */
export type ComposerSize = "dock" | "expanded";

export const COMPOSER_SIZE_KEY = "un:composer:size";

type Store = Pick<Storage, "getItem" | "setItem">;
type GetStore = () => Store;

const browserStore: GetStore = () => window.localStorage;

/** The size this browser chose the last time; the dock when it never did. */
export function loadComposerSize(
	getStore: GetStore = browserStore
): ComposerSize {
	try {
		return getStore().getItem(COMPOSER_SIZE_KEY) === "expanded"
			? "expanded"
			: "dock";
	} catch {
		return "dock";
	}
}

export function storeComposerSize(
	size: ComposerSize,
	getStore: GetStore = browserStore
): void {
	try {
		getStore().setItem(COMPOSER_SIZE_KEY, size);
	} catch {
		// Storage is off: the choice lasts for this page only.
	}
}

let current: ComposerSize | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function read(): ComposerSize {
	current ??= loadComposerSize();
	return current;
}

/** Moves the composer, now and the next time it opens. */
export function setComposerSize(size: ComposerSize): void {
	current = size;
	storeComposerSize(size);
	for (const listener of listeners) {
		listener();
	}
}

export function useComposerSize(): ComposerSize {
	return useSyncExternalStore(subscribe, read, () => "dock");
}
