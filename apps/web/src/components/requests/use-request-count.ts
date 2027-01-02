"use client";

import type { OwnToolRequestCount } from "@updatenight/types/tool-request";
import { useCallback } from "react";
import { usePoll } from "@/src/components/messages/use-poll";
import { apiGet } from "@/src/lib/api";
import { askOnce } from "@/src/lib/ask-again";
import { createLiveState, useLiveState } from "@/src/lib/live-state";

/** An admin answers in hours or days, so there is no rush. */
const EVERY_MS = 5 * 60_000;
/** The rail and the phone bar both ask; one answer does for both. */
const FRESH_MS = 4 * 60_000;

const count = createLiveState<OwnToolRequestCount>();
let askedAt = 0;

const asking = askOnce(async () => {
	count.sync(
		"me",
		await apiGet<OwnToolRequestCount>("/api/tool-requests/mine/new")
	);
	askedAt = Date.now();
});

/** Asks again: after a request was sent, or its answer was read. */
export function refreshRequestCount(): Promise<void> {
	return asking.after();
}

/**
 * How many tool requests of this person have an answer they have not seen;
 * null while they never sent one, or it is not known yet.
 */
export function useNewAnswers(): number | null {
	const counts = useLiveState(count, "me");
	const check = useCallback(async () => {
		if (count.get("me") === undefined || Date.now() - askedAt > FRESH_MS) {
			await asking.join();
		}
	}, []);
	usePoll(check, EVERY_MS);
	return counts && counts.total > 0 ? counts.decided : null;
}
