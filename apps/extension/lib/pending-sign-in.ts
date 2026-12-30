// The sign-in that waits for an approval on the website. It is kept for the
// session, so a background that was stopped can go on asking, and a popup
// that opens again still shows that it waits.

import { dropSession, readSession, writeSession } from "./session-store";

export const PENDING_SIGN_IN_KEY = "un_pending_sign_in";

/** Popup to background: go on asking for the sign-in that waits, if there is one. */
export const RESUME_POLL = "RESUME_POLL";

export interface PendingSignIn {
	deviceCode: string;
	/** When the code stops working, in milliseconds since 1970. */
	expiresAt: number;
	/** Seconds between two questions. */
	interval: number;
}

/** What was kept, when it is whole and its code still works. */
export function readPendingSignIn(value: unknown, now = Date.now()): PendingSignIn | null {
	if (typeof value !== "object" || value === null) return null;
	const { deviceCode, expiresAt, interval } = value as Record<string, unknown>;
	if (typeof deviceCode !== "string" || !deviceCode) return null;
	if (typeof expiresAt !== "number" || !(expiresAt > now)) return null;
	return { deviceCode, expiresAt, interval: typeof interval === "number" && interval > 0 ? interval : 5 };
}

export async function getPendingSignIn(): Promise<PendingSignIn | null> {
	return readPendingSignIn(await readSession(PENDING_SIGN_IN_KEY));
}

/**
 * Keeps it. Written again at every question: a call to the browser and the
 * change it causes both tell the browser that the background is still at work.
 */
export async function keepPendingSignIn(pending: PendingSignIn): Promise<void> {
	await writeSession(PENDING_SIGN_IN_KEY, { ...pending, askedAt: Date.now() });
}

/** Forgets this sign-in, and leaves a newer one alone. */
export async function dropPendingSignIn(deviceCode: string): Promise<void> {
	const kept = await getPendingSignIn();
	if (!kept || kept.deviceCode === deviceCode) await dropSession(PENDING_SIGN_IN_KEY);
}
