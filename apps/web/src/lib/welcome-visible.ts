import { useSyncExternalStore } from "react";

/**
 * Whether the welcome banner is on the page. The banner says so itself, as it
 * can close in the browser (its cross, or the account that closed it on
 * another device). Null until a banner has been drawn.
 */
let visible: boolean | null = null;
const listeners = new Set<() => void>();

export function setWelcomeVisible(next: boolean): void {
	visible = next;
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/**
 * Whether the welcome banner shows. Until the banner has told, the answer of
 * the server (`initial`) stands, so nothing moves while the page loads.
 */
export function useWelcomeVisible(initial: boolean): boolean {
	return useSyncExternalStore(
		subscribe,
		() => visible ?? initial,
		() => initial
	);
}
