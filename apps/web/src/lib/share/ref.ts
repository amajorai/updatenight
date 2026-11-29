import { normalizeReferralCode } from "@updatenight/types/referral";

// The signed-in visitor's own referral code, kept in the browser tab. It is
// filled in after sign-in by `ShareRefSync` (src/components/referral) and
// cleared on sign-out. On the server it is never set, so a page rendered
// there carries no code and one visitor's code can never reach another.

let shareRef: string | null = null;
const listeners = new Set<() => void>();

/**
 * The referral code to put on share links as `ref`, or null when there is
 * none: the visitor is signed out, or the code has not arrived yet. Every
 * share link reads it through here.
 */
export function getShareRef(): string | null {
	return shareRef;
}

/**
 * Sets or clears the code. Only a value with the exact shape of a referral
 * code is kept, and only in a browser.
 */
export function setShareRef(code: string | null): void {
	if (typeof window === "undefined") {
		return;
	}
	const next = code === null ? null : normalizeReferralCode(code);
	if (next === shareRef) {
		return;
	}
	shareRef = next;
	for (const listener of listeners) {
		listener();
	}
}

/** Calls `listener` whenever the code changes. Returns the unsubscribe. */
export function subscribeShareRef(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** What a page rendered on the server carries: no code. */
export function getServerShareRef(): null {
	return null;
}
