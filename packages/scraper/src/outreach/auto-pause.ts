/**
 * Auto-pause (TARGETING section 7): sending stops at once, with no human
 * needed, on too many bounces, any complaint, a blocklist hit or two angry
 * replies in a day. Only an admin can resume, and the resume is logged
 * with who and when.
 */
import { AUTO_PAUSE } from "./config.ts";

export interface PauseSignals {
	/** Angry replies received this SGT day. */
	angryRepliesToday: number;
	/** A blocklist lists the sending domain or its IP. */
	blocklisted: boolean;
	/** Bounces among the last 100 sends. */
	bouncesInWindow: number;
	/** Bounces among this SGT day's sends. */
	bouncesToday: number;
	/** Complaints since sending last resumed. */
	complaintsSinceResume: number;
	/** Sends counted for the bounce window (at most 100). */
	sendsInWindow: number;
	/** Sends this SGT day. */
	sendsToday: number;
}

/** Why sending must pause, or null when it may go on. */
export function autoPauseReason(signals: PauseSignals): string | null {
	const limits = AUTO_PAUSE;
	if (signals.complaintsSinceResume >= limits.complaints) {
		return `spam complaint (${signals.complaintsSinceResume})`;
	}
	if (signals.blocklisted) {
		return "sending domain on a blocklist";
	}
	if (signals.angryRepliesToday >= limits.angryRepliesPerDay) {
		return `${signals.angryRepliesToday} angry replies today`;
	}
	if (
		signals.sendsInWindow > 0 &&
		signals.bouncesInWindow / signals.sendsInWindow > limits.bounceRate
	) {
		return `bounces ${signals.bouncesInWindow} of the last ${signals.sendsInWindow} sends`;
	}
	if (
		signals.sendsToday >= limits.dayMinSample &&
		signals.bouncesToday / signals.sendsToday > limits.bounceRate
	) {
		return `bounces ${signals.bouncesToday} of ${signals.sendsToday} sends today`;
	}
	return null;
}
