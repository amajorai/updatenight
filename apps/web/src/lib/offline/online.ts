/**
 * Whether the app has a working connection. Three signals feed it:
 * `navigator.onLine`, the browser's `online` and `offline` events, and the
 * service worker telling the pages that requests fail or work again.
 *
 * This file has no React in it, so the API helper can use it too. The hook
 * is in use-online.ts.
 */
import { sendToWorker, subscribeWorkerEvents } from "./messages";

/** Shown wherever an action can not run without a connection. */
export const NEEDS_CONNECTION = "You're offline. This needs a connection.";
export const OFFLINE_NOTICE = "You're offline. Showing saved pages.";
export const BACK_ONLINE_NOTICE = "You're back online";

const PROBE_INTERVAL_MS = 15_000;
const PROBE_PATH = "/sw.js";

export interface OnlineState {
	/** What the browser says about the network interface. */
	browserOnline: boolean;
	/** False after the worker saw requests fail, until one works again. */
	requestsOk: boolean;
}

export type OnlineEvent =
	| { type: "browser"; online: boolean }
	/** A request of the page itself reached the server, past every cache. */
	| { type: "probe" }
	| { type: "requests"; ok: boolean };

export const INITIAL_ONLINE_STATE: OnlineState = {
	browserOnline: true,
	requestsOk: true,
};

export function reduceOnline(
	state: OnlineState,
	event: OnlineEvent
): OnlineState {
	if (event.type === "browser") {
		// A new connection is trusted until a request fails on it.
		return event.online
			? { browserOnline: true, requestsOk: true }
			: { browserOnline: false, requestsOk: state.requestsOk };
	}
	if (event.type === "probe") {
		// The page itself reached the server: that proves there is a connection.
		return { browserOnline: true, requestsOk: true };
	}
	// What the worker saw. An answer that "worked" may have come from the
	// browser's own HTTP cache, so it never overrides the browser saying
	// "offline". Only the probe does.
	return { browserOnline: state.browserOnline, requestsOk: event.ok };
}

export function isOnlineState(state: OnlineState): boolean {
	return state.browserOnline && state.requestsOk;
}

let current: OnlineState = INITIAL_ONLINE_STATE;
const listeners = new Set<() => void>();

function dispatch(event: OnlineEvent): void {
	const before = isOnlineState(current);
	current = reduceOnline(current, event);
	if (isOnlineState(current) !== before) {
		for (const listener of listeners) {
			listener();
		}
	}
}

export function subscribeOnline(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** The current answer of the store. True on the server and before the watch starts. */
export function getOnline(): boolean {
	return isOnlineState(current);
}

/** True when the browser itself says there is no network (the hard signal). */
export function isBrowserOffline(): boolean {
	return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** True when an action that needs the network can not work right now. */
export function isOfflineNow(): boolean {
	return isBrowserOffline() || !getOnline();
}

/** The message for a failed action: the offline one when that is the reason. */
export function connectionMessage(fallback: string): string {
	return isOfflineNow() ? NEEDS_CONNECTION : fallback;
}

export const SIGN_OUT_OFFLINE_NOTICE =
	"You're offline, so you are still signed in. The pages saved on this device were deleted. Sign out again when you're back online.";
export const SIGN_OUT_FAILED_NOTICE =
	"Sign-out did not work. You are still signed in. Try again.";
/** Longer than a normal toast: the visitor may be about to walk away. */
export const SIGN_OUT_FAILED_TOAST_MS = 20_000;

/**
 * What to tell a visitor whose sign-out request did not reach the server. On
 * a shared device they must know that the session is still there.
 */
export function signOutFailedMessage(): string {
	return isOfflineNow() ? SIGN_OUT_OFFLINE_NOTICE : SIGN_OUT_FAILED_NOTICE;
}

/**
 * While one of the signals says "offline", ask the server now and then. HEAD
 * requests are not handled by the worker and the HTTP cache is switched off,
 * so an answer is a real one.
 */
async function probe(): Promise<void> {
	if (isOnlineState(current)) {
		return;
	}
	try {
		const response = await fetch(PROBE_PATH, {
			cache: "no-store",
			method: "HEAD",
		});
		if (response.ok) {
			dispatch({ type: "probe" });
		}
	} catch {
		// Still no connection.
	}
}

/** True when the worker's answer to un:status says that requests fail. */
export function workerSaysRequestsFail(result: unknown): boolean {
	return (
		typeof result === "object" &&
		result !== null &&
		(result as { networkOk?: unknown }).networkOk === false
	);
}

/**
 * The worker tells the pages only when its view changes. A page that was
 * loaded from the cache after requests began to fail would never hear it, so
 * it asks once on start. The probe follows at once, in case that view is old.
 */
async function askWorker(): Promise<void> {
	const reply = await sendToWorker({ type: "un:status" });
	if (reply?.ok && workerSaysRequestsFail(reply.result)) {
		dispatch({ type: "requests", ok: false });
		await probe();
	}
}

/** Starts listening. Call once in the browser. Returns the stop function. */
export function startOnlineWatch(): () => void {
	if (typeof window === "undefined") {
		return () => undefined;
	}
	dispatch({ type: "browser", online: navigator.onLine });
	const goOnline = () => dispatch({ type: "browser", online: true });
	const goOffline = () => dispatch({ type: "browser", online: false });
	window.addEventListener("online", goOnline);
	window.addEventListener("offline", goOffline);
	const stopWorkerEvents = subscribeWorkerEvents((event) => {
		if (event.type === "un:network") {
			dispatch({ type: "requests", ok: event.ok });
		}
	});
	askWorker().catch(() => undefined);
	const timer = window.setInterval(() => {
		if (navigator.onLine === false && current.browserOnline) {
			// An "offline" event that was missed.
			goOffline();
		}
		probe().catch(() => undefined);
	}, PROBE_INTERVAL_MS);
	return () => {
		window.removeEventListener("online", goOnline);
		window.removeEventListener("offline", goOffline);
		stopWorkerEvents();
		window.clearInterval(timer);
	};
}

/** For tests only. */
export function resetOnlineForTest(state: OnlineState = INITIAL_ONLINE_STATE) {
	current = state;
}

/** For tests only. */
export function dispatchOnlineForTest(event: OnlineEvent): void {
	dispatch(event);
}
