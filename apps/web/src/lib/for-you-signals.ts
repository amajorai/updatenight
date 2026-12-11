"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { apiPost } from "@/src/lib/api";
import { signedInNow } from "@/src/lib/self-library-store";

/**
 * What a person does with cards, which For you learns from: a card opened, a
 * card read for a while, a card shared. Likes, replies and saves are read
 * from the account by the API, so they are not kept here. This browser keeps
 * the last few hundred (a visitor's only copy) and, signed in, sends each to
 * the account in small batches.
 */

export type ForYouSignalAction = "open" | "dwell" | "share";
export type ForYouSignalTarget = "entry" | "news" | "post";

export interface ForYouSignal {
	action: ForYouSignalAction;
	at: string;
	id: string;
	type: ForYouSignalTarget;
}

export const SIGNALS_KEY = "un_for_you_signals_v1";
export const SIGNALS_API = "/api/me/signals";

/** The most this browser keeps; the oldest go first. */
export const MAX_SIGNALS = 300;

/** One open or one read of a card counts once in this time. */
const REPEAT_MS = 30 * 60_000;

/** Signals wait this long so a few go to the account in one request. */
const BATCH_MS = 2500;

const OBJECT_ID = /^[a-f\d]{24}$/i;

let cache: ForYouSignal[] | null = null;
const listeners = new Set<() => void>();
let pending: ForYouSignal[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function parseSignals(raw: string | null): ForYouSignal[] {
	if (!raw) {
		return [];
	}
	try {
		const value = JSON.parse(raw) as unknown;
		if (!Array.isArray(value)) {
			return [];
		}
		return value.filter(
			(item): item is ForYouSignal =>
				Boolean(item) &&
				typeof item === "object" &&
				typeof (item as ForYouSignal).id === "string" &&
				typeof (item as ForYouSignal).at === "string" &&
				["open", "dwell", "share"].includes((item as ForYouSignal).action) &&
				["entry", "news", "post"].includes((item as ForYouSignal).type)
		);
	} catch {
		return [];
	}
}

function read(): ForYouSignal[] {
	if (cache) {
		return cache;
	}
	try {
		cache = parseSignals(window.localStorage.getItem(SIGNALS_KEY));
	} catch {
		cache = [];
	}
	return cache;
}

/**
 * The log with `signal` added, unless the same action on the same card is
 * already there from the last half hour. Newest last, at most MAX_SIGNALS.
 */
export function withSignal(
	log: readonly ForYouSignal[],
	signal: ForYouSignal
): ForYouSignal[] | null {
	const time = Date.parse(signal.at);
	const repeat = log.some(
		(item) =>
			item.id === signal.id &&
			item.type === signal.type &&
			item.action === signal.action &&
			time - Date.parse(item.at) < REPEAT_MS
	);
	if (repeat) {
		return null;
	}
	return [...log, signal].slice(-MAX_SIGNALS);
}

async function flush() {
	timer = null;
	const batch = pending.splice(0, 50);
	if (batch.length === 0 || !(await signedInNow())) {
		pending = [];
		return;
	}
	try {
		await apiPost(SIGNALS_API, { signals: batch });
	} catch {
		// This browser still has them, and sends them with every For you load.
	}
	if (pending.length > 0) {
		timer = setTimeout(flush, BATCH_MS);
	}
}

/** Notes that the person did something with a card. */
export function recordSignal(
	action: ForYouSignalAction,
	target: { id: string; type: ForYouSignalTarget }
) {
	if (typeof window === "undefined" || !OBJECT_ID.test(target.id)) {
		return;
	}
	const signal: ForYouSignal = {
		action,
		at: new Date().toISOString(),
		id: target.id,
		type: target.type,
	};
	const next = withSignal(read(), signal);
	if (!next) {
		return;
	}
	cache = next;
	try {
		window.localStorage.setItem(SIGNALS_KEY, JSON.stringify(next));
	} catch {
		// Private windows may refuse storage; it still counts in memory.
	}
	for (const listener of listeners) {
		listener();
	}
	pending.push(signal);
	if (!timer) {
		timer = setTimeout(flush, BATCH_MS);
	}
}

/** The signals of this browser, newest last. */
export function signalsNow(): ForYouSignal[] {
	return read();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	const onStorage = (event: StorageEvent) => {
		if (event.key === SIGNALS_KEY) {
			cache = null;
			listener();
		}
	};
	window.addEventListener("storage", onStorage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
}

/** A card counts as read after this long mostly on screen. */
export const DWELL_MS = 4000;

/** How much of a card must be on screen for its time to count. */
const DWELL_SHARE = 0.6;

/**
 * The signals of one card: a link in it opened ("open"), and the card mostly
 * on screen for four seconds ("dwell"). Put `ref` and `onClickCapture` on the
 * card's outer element.
 */
export function useCardSignals(target: {
	id: string;
	type: ForYouSignalTarget;
}) {
	const ref = useRef<HTMLElement | null>(null);
	const { id, type } = target;
	useEffect(() => {
		const element = ref.current;
		if (!element || typeof IntersectionObserver === "undefined") {
			return;
		}
		let timer: ReturnType<typeof setTimeout> | null = null;
		const stop = () => {
			if (timer) {
				clearTimeout(timer);
				timer = null;
			}
		};
		const observer = new IntersectionObserver(
			([seen]) => {
				if (seen?.isIntersecting && seen.intersectionRatio >= DWELL_SHARE) {
					timer ??= setTimeout(() => {
						recordSignal("dwell", { id, type });
						observer.disconnect();
					}, DWELL_MS);
				} else {
					stop();
				}
			},
			{ threshold: [0, DWELL_SHARE, 1] }
		);
		observer.observe(element);
		return () => {
			stop();
			observer.disconnect();
		};
	}, [id, type]);
	const onClickCapture = useCallback(
		(event: { target: EventTarget | null }) => {
			const link =
				event.target instanceof Element
					? event.target.closest("a[href]")
					: null;
			if (link) {
				recordSignal("open", { id, type });
			}
		},
		[id, type]
	);
	return { onClickCapture, ref };
}

const NONE: ForYouSignal[] = [];

/** The signals of this browser, as a hook; empty on the server. */
export function useForYouSignals(): ForYouSignal[] {
	return useSyncExternalStore(subscribe, read, () => NONE);
}
