/**
 * Reads the auto-pause signals from the store and pauses when one trips.
 * Runs before every send and after every bounce, complaint and reply.
 * Resuming is admin-only and logged with who and when (resumeSending).
 */

import { autoPauseReason, type PauseSignals } from "./auto-pause.ts";
import { AUTO_PAUSE } from "./config.ts";
import type { OutreachStore } from "./store.ts";
import { startOfSgtDay } from "./time.ts";
import type { OutreachState } from "./types.ts";

const OUTBOUND = ["first", "followup"] as const;

export async function readPauseSignals(
	store: OutreachStore,
	state: OutreachState,
	now: Date
): Promise<PauseSignals> {
	// A resume starts a clean slate: nothing sent before it counts again.
	const resumedAt = state.resumedAt ?? new Date(0);
	const dayStart = new Date(
		Math.max(startOfSgtDay(now).getTime(), resumedAt.getTime())
	);
	const window = await store.latestOutbound(AUTO_PAUSE.bounceWindow);
	const counted = window.filter(
		(message) =>
			message.status !== "suppressed" &&
			message.status !== "failed" &&
			message.sentAt.getTime() >= resumedAt.getTime()
	);
	const [sendsToday, bouncesToday, complaints, angry] = await Promise.all([
		store.countMessages({
			since: dayStart,
			kinds: [...OUTBOUND],
			statuses: ["sent", "delivered", "bounced", "complained"],
		}),
		store.countMessages({
			since: dayStart,
			kinds: [...OUTBOUND],
			statuses: ["bounced"],
		}),
		store.countMessages({
			since: resumedAt,
			kinds: [...OUTBOUND, "reply"],
			statuses: ["complained"],
		}),
		store.countAngryRepliesSince(dayStart),
	]);
	return {
		sendsInWindow: counted.length,
		bouncesInWindow: counted.filter((message) => message.status === "bounced")
			.length,
		sendsToday,
		bouncesToday,
		complaintsSinceResume: complaints,
		angryRepliesToday: angry,
		blocklisted: state.blocklistResult === "listed",
	};
}

/** Pauses sending when a signal trips. Returns the reason, or null. */
export async function enforceAutoPause(
	store: OutreachStore,
	now: Date
): Promise<string | null> {
	const state = await store.getState();
	if (state.paused) {
		return state.pauseReason;
	}
	const reason = autoPauseReason(await readPauseSignals(store, state, now));
	if (reason) {
		await store.updateState({
			paused: true,
			pauseReason: reason,
			pausedAt: now,
		});
		await store.logEvent("auto-paused", reason);
	}
	return reason;
}

/**
 * Lifts a pause. Admin only, after CEO's OK; the route checks the role and
 * also writes the audit log. Complaints before now stop counting.
 */
export async function resumeSending(
	store: OutreachStore,
	input: { actorId: string; note: string; now: Date }
): Promise<void> {
	const state = await store.getState();
	await store.updateState({
		paused: false,
		pauseReason: null,
		pausedAt: null,
		resumedAt: input.now,
		blocklistResult:
			state.blocklistResult === "listed" ? null : state.blocklistResult,
	});
	await store.logEvent(
		"resumed",
		`resumed after "${state.pauseReason ?? "no pause"}": ${input.note}`,
		input.actorId
	);
}
