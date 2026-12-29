"use client";

/**
 * The docked composer's shared state, readable from anywhere in the app.
 *
 * - `mode`: which tab of the composer is showing (post or reply, search, AI).
 * - `insertDraft(text)`: put text into the post or reply draft from outside
 *   the composer, for example the AI chat's "Insert into reply". The text
 *   waits in `pendingInsert` until the mounted composer takes it.
 * - The page context: which thread or post the user is on, so the AI chat
 *   knows where the user is (`useComposerContext()`).
 *
 * A tiny external store on `useSyncExternalStore`, no extra dependency.
 */

import { useEffect, useSyncExternalStore } from "react";

export const COMPOSER_MODES = ["post", "search", "ai"] as const;
export type ComposerMode = (typeof COMPOSER_MODES)[number];

/** Where the composer is docked, as the page that mounts it describes it. */
export interface ComposerContextValue {
	/** The kind of page: the feed, one post's page, or an item's. */
	kind: "feed" | "post" | "item";
	/** The post or comment being replied to, or null for a new post. */
	postId: string | null;
	/** The thread the composer replies in (the root post id), or null on the feed. */
	threadId: string | null;
	/** A short title for the place: the post's first line, the item's name. */
	title: string | null;
}

export interface PendingInsert {
	/** Increases with every insert, so the same text twice still counts twice. */
	id: number;
	text: string;
}

export interface ComposerState {
	context: ComposerContextValue | null;
	/** Whether the panel above the bar (search results) is open. */
	expanded: boolean;
	mode: ComposerMode;
	pendingInsert: PendingInsert | null;
}

const initialState: ComposerState = {
	mode: "post",
	expanded: false,
	pendingInsert: null,
	context: null,
};

let state: ComposerState = initialState;
let insertCounter = 0;
const listeners = new Set<() => void>();

function setState(patch: Partial<ComposerState>) {
	const next = { ...state, ...patch };
	const changed = (Object.keys(patch) as (keyof ComposerState)[]).some(
		(key) => !Object.is(state[key], next[key])
	);
	if (!changed) {
		return;
	}
	state = next;
	for (const listener of listeners) {
		listener();
	}
}

export interface ComposerActions {
	/** Put text into the post or reply draft and show the Post/Reply tab. */
	insertDraft: (text: string) => void;
	/** Used by pages: say where the composer is docked (null when it leaves). */
	setContext: (context: ComposerContextValue | null) => void;
	/** Open or close the panel above the bar. */
	setExpanded: (expanded: boolean) => void;
	/** Switch the composer's tab. Post mode closes the panel above the bar. */
	setMode: (mode: ComposerMode) => void;
	/** Used by the composer: take the waiting insert once it is in the editor. */
	takePendingInsert: (id: number) => void;
}

export const composerActions: ComposerActions = {
	setMode(mode) {
		if (!COMPOSER_MODES.includes(mode)) {
			return;
		}
		setState({ mode, expanded: mode !== "post" });
	},
	insertDraft(text) {
		if (text.trim().length === 0) {
			return;
		}
		insertCounter += 1;
		setState({
			mode: "post",
			expanded: false,
			pendingInsert: { id: insertCounter, text },
		});
	},
	setExpanded(expanded) {
		setState({ expanded });
	},
	takePendingInsert(id) {
		if (state.pendingInsert?.id === id) {
			setState({ pendingInsert: null });
		}
	},
	setContext(context) {
		setState({ context });
	},
};

export type ComposerStore = ComposerState & ComposerActions;

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function getSnapshot() {
	return state;
}

function getServerSnapshot() {
	return initialState;
}

/** The store outside React (event handlers, the AI chat module). */
export const composerStore = {
	getState: (): ComposerStore => selectFrom(state, (store) => store),
	subscribe,
	...composerActions,
};

/**
 * Read the composer's state and actions. With a selector, the component only
 * re-renders when the selected value changes:
 *
 *   const insertDraft = useComposerStore((s) => s.insertDraft);
 *   const mode = useComposerStore((s) => s.mode);
 */
export function useComposerStore(): ComposerStore;
export function useComposerStore<T>(selector: (store: ComposerStore) => T): T;
export function useComposerStore<T>(
	selector?: (store: ComposerStore) => T
): T | ComposerStore {
	const select: (store: ComposerStore) => T | ComposerStore =
		selector ?? ((store: ComposerStore) => store);
	return useSyncExternalStore(
		subscribe,
		() => selectFrom(getSnapshot(), select),
		() => selectFrom(getServerSnapshot(), select)
	);
}

// The whole store is a new object per snapshot; cache it so
// useSyncExternalStore sees the same value until the state changes. Selectors
// must return stored values (fields, actions), not build new objects.
const storeCache = new WeakMap<ComposerState, ComposerStore>();

function selectFrom<T>(
	snapshot: ComposerState,
	select: (store: ComposerStore) => T
): T {
	let store = storeCache.get(snapshot);
	if (!store) {
		store = { ...snapshot, ...composerActions };
		storeCache.set(snapshot, store);
	}
	return select(store);
}

/** Where the user is: the thread or post the docked composer belongs to. */
export function useComposerContext(): ComposerContextValue | null {
	return useComposerStore(selectContext);
}

function selectContext(store: ComposerStore) {
	return store.context;
}

/**
 * Pages call this to say where the composer is docked. The context clears
 * when the page unmounts.
 */
export function usePublishComposerContext(
	context: ComposerContextValue | null
) {
	const kind = context?.kind ?? null;
	const threadId = context?.threadId ?? null;
	const postId = context?.postId ?? null;
	const title = context?.title ?? null;
	useEffect(() => {
		composerActions.setContext(kind ? { kind, threadId, postId, title } : null);
		return () => {
			composerActions.setContext(null);
		};
	}, [kind, threadId, postId, title]);
}

/** Tests only: put the store back to its first state. */
export function resetComposerStoreForTests() {
	state = initialState;
	insertCounter = 0;
}
