/**
 * A send whose answer never came: the email may have gone out. It is tried
 * again with the same idempotency key, so useSend sends it at most once.
 * useSend forgets a key 24 hours after the answer; from then on the email
 * counts as sent and nothing more goes to this target.
 */
import { HOUR_MS } from "./config.ts";
import { KillSwitchError } from "./kill-switch.ts";
import type { OutreachStore } from "./store.ts";
import type { Rendered } from "./templates.ts";
import type { OutreachTarget } from "./types.ts";
import { UseSendError } from "./usesend.ts";

/** An hour less than useSend keeps a key, for the send itself. */
const KEY_LIFE_MS = 23 * HOUR_MS;
const NO_ANSWER_REASON = "useSend never answered: counted as sent";
const IN_PROGRESS_RE = /in progress/i;

/** True when a repeat of this target's open send could be a second email. */
export function sendIsTooOld(target: OutreachTarget, now: Date): boolean {
	return (
		target.askedAt !== null &&
		now.getTime() - target.askedAt.getTime() >= KEY_LIFE_MS
	);
}

/** True when useSend has already taken an email with this key. */
export function wasTaken(error: unknown): boolean {
	return (
		error instanceof UseSendError &&
		error.status === 409 &&
		!IN_PROGRESS_RE.test(error.message)
	);
}

/** True when the email surely did not go out with this call. */
export function wasRefused(error: unknown): boolean {
	if (error instanceof KillSwitchError) {
		return true;
	}
	return (
		error instanceof UseSendError &&
		error.status >= 400 &&
		error.status < 500 &&
		error.status !== 409
	);
}

/**
 * Ends a target whose email may have gone out. The email gets its row, so
 * the caps and the 30 days between emails to one domain count it too.
 */
export async function countAsSent(
	store: OutreachStore,
	input: {
		askedAt: Date;
		kind: "first" | "followup";
		rendered: Rendered;
		target: OutreachTarget;
	}
): Promise<void> {
	const { askedAt, kind, rendered, target } = input;
	await store.updateTarget(target.id, {
		askedAt: null,
		rejectReason: NO_ANSWER_REASON,
		status: "done",
		...(kind === "first"
			? { firstSentAt: askedAt }
			: { followUpSentAt: askedAt }),
	});
	await store.insertMessage({
		targetId: target.id,
		kind,
		segment: target.segment,
		templateId: rendered.templateId,
		toHash: target.emailHash,
		toMasked: target.emailMasked,
		domain: target.domain,
		subject: rendered.ok ? rendered.subject : "unknown",
		status: "sent",
		providerId: null,
		sentAt: askedAt,
		sentBy: null,
	});
	await store.logEvent(
		"send-unanswered",
		`${rendered.templateId} to ${target.emailMasked}: ${NO_ANSWER_REASON}`
	);
}
