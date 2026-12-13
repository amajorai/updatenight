/**
 * The fixed rules of a send: how long a run holds an issue, when the list's
 * health stops it, how fast emails go out, and how long the loop waits when
 * the provider cannot be reached. Plain functions, so the tests can check
 * every edge.
 */
import type { IssueStats } from "@updatenight/types/newsletter";

const MS_PER_SECOND = 1000;
const PERCENT = 100;

/**
 * How long a run holds the send lock of an issue without renewing it. It is
 * renewed before each email, and one email takes at most a few tries of 20
 * seconds, so only a run that died loses it.
 */
export const LOCK_TTL_MS = 5 * 60 * 1000;

/** A claimed row older than this belongs to a run that died; it is sent again. */
export const CLAIM_STALE_MS = LOCK_TTL_MS;

/**
 * How long after a first try with no answer a row may still be tried.
 * useSend keeps an idempotency key for 24 hours (provider-usesend.ts), so a
 * later try with the same key could deliver the email a second time; an
 * hour is kept as a margin for clocks and a try in flight.
 */
export const UNANSWERED_RETRY_MS = 23 * 60 * 60 * 1000;

/** Whether a row whose first unanswered try was at `triedAt` is past retrying. */
export function pastRetryWindow(triedAt: Date | null, now: Date): boolean {
	return (
		triedAt !== null && now.getTime() - triedAt.getTime() >= UNANSWERED_RETRY_MS
	);
}

/** The bounce and complaint limits count only after this many emails. */
export const HEALTH_MIN_SENT = 200;
/** More hard bounces than this share of the emails sent stops the issue. */
export const BOUNCE_LIMIT = 0.05;
/** More spam complaints than this share of the emails sent stops the issue. */
export const COMPLAINT_LIMIT = 0.003;

const BOUNCE_HALT = "Bounces passed 5 percent of the emails sent";
const COMPLAINT_HALT = "Spam complaints passed 0.3 percent of the emails sent";

/** The reasons a send stops with, as an admin reads them. */
export const HALT_REASONS = {
	providerKey: "The email provider refused the key or the sending domain",
	refusedInRow: "The email provider refused every email",
	render: "The email could not be made",
} as const;

/** Waits after a failed handover: 5, 10, 20, 40 seconds, then 60. */
const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 60_000;
/** Handovers in a row that fail before the run gives up until the next tick. */
export const MAX_UNAVAILABLE_IN_A_ROW = 5;
/**
 * Emails in a row that the provider refuses before the issue stops. One
 * refused email is about that reader. This many in a row is about the mail
 * itself (a sending setup the provider refuses with a code this list does
 * not know as one), and going on would mark every reader failed.
 */
export const MAX_REFUSED_IN_A_ROW = 5;

function share(part: number, whole: number): string {
	return `${part} of ${whole}, ${((part / whole) * PERCENT).toFixed(1)} percent`;
}

/**
 * Why the list's health stops this issue, or null. Bounces and complaints
 * arrive from the provider's webhook while the issue goes out; a high share
 * of either means the list or the mail has a problem, and every further
 * email hurts the sender's name.
 */
export function healthHaltReason(
	stats: Pick<IssueStats, "bounced" | "complained" | "sent">
): string | null {
	if (stats.sent < HEALTH_MIN_SENT) {
		return null;
	}
	if (stats.bounced / stats.sent > BOUNCE_LIMIT) {
		return `${BOUNCE_HALT} (${share(stats.bounced, stats.sent)})`;
	}
	if (stats.complained / stats.sent > COMPLAINT_LIMIT) {
		return `${COMPLAINT_HALT} (${share(stats.complained, stats.sent)})`;
	}
	return null;
}

/**
 * Whether a halted issue may be started again. A stop for the list's
 * health is final: the same readers would bounce or complain again. A stop
 * by an admin or by the provider's key may go on once it is fixed.
 */
export function mayRestartHalted(haltReason: string | null): boolean {
	const reason = haltReason ?? "";
	return !(reason.startsWith(BOUNCE_HALT) || reason.startsWith(COMPLAINT_HALT));
}

/** The time between two handovers at a rate of `perSecond` emails. */
export function sendIntervalMs(perSecond: number): number {
	return Math.ceil(MS_PER_SECOND / Math.max(1, perSecond));
}

/** The wait after the `failures`th failed handover in a row (1 is the first). */
export function retryDelayMs(failures: number): number {
	const exponent = Math.max(0, failures - 1);
	return Math.min(RETRY_BASE_MS * 2 ** exponent, RETRY_MAX_MS);
}
