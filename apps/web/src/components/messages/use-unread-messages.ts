"use client";

import type { UnreadMessages } from "@updatenight/types";
import { useCallback } from "react";
import { apiGet } from "@/src/lib/api";
import { createLiveState, useLiveState } from "@/src/lib/live-state";
import { usePoll } from "./use-poll";

const EVERY_MS = 60_000;
/** The rail and the phone bar both ask; one answer does for both. */
const FRESH_MS = 30_000;

const unread = createLiveState<UnreadMessages>();

// Whether the API has direct messages on; asked once per page load.
let on: boolean | null = null;
let askedAt = 0;
let pending: Promise<void> | null = null;

async function load(): Promise<void> {
	on ??=
		(await apiGet<{ directMessages?: boolean }>("/api/capabilities"))
			.directMessages === true;
	if (on) {
		unread.sync("me", await apiGet<UnreadMessages>("/api/messages/unread"));
	}
	askedAt = Date.now();
}

/** Asks again how much is unread: after reading, deleting or accepting. */
export function refreshUnread(): Promise<void> {
	pending ??= load().finally(() => {
		pending = null;
	});
	return pending;
}

/**
 * How many conversations and requests have something new; null while direct
 * messages are off or not known yet.
 */
export function useUnreadCounts(): UnreadMessages | null {
	const counts = useLiveState(unread, "me");
	const check = useCallback(async () => {
		const known = on === false || unread.get("me") !== undefined;
		if (!known || Date.now() - askedAt > FRESH_MS) {
			await refreshUnread();
		}
	}, []);
	usePoll(check, EVERY_MS);
	return counts ?? null;
}

/** Everything unread as one number, for the account menu. */
export function useUnreadMessages(): number | null {
	const counts = useUnreadCounts();
	return counts ? counts.messages + counts.requests : null;
}
