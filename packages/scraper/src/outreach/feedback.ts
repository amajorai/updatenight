/**
 * Delivery feedback: bounces, complaints and deliveries, from SES through
 * SNS or from useSend's signed webhook. Both feeds may report the same
 * event, so every step here is safe to repeat. A permanent bounce
 * suppresses the address; a complaint suppresses the address and its
 * domain. Either one then runs the auto-pause check.
 */
import {
	hashEmail,
	isValidSyntax,
	maskEmail,
	normalizeEmail,
} from "./address.ts";
import { enforceAutoPause } from "./pause-check.ts";
import type { OutreachStore } from "./store.ts";
import { suppressAddress } from "./suppression.ts";
import type { MessageStatus, OutreachMessageRecord } from "./types.ts";

export type FeedbackKind = "bounce" | "complaint" | "delivered";

export interface FeedbackEvent {
	kind: FeedbackKind;
	/** Bounces only: true for a hard (permanent) bounce. */
	permanent: boolean;
	/** The useSend email id, when the event came from useSend. */
	providerId: string | null;
	recipients: string[];
	source: "ses" | "usesend";
}

/** A status never moves back: a delivered email can still bounce later. */
const STATUS_RANK: Record<MessageStatus, number> = {
	failed: 0,
	suppressed: 0,
	sent: 1,
	delivered: 2,
	bounced: 3,
	complained: 4,
};

function record(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

function addresses(list: unknown, key: string | null): string[] {
	if (!Array.isArray(list)) {
		return [];
	}
	const out: string[] = [];
	for (const item of list) {
		const value = key ? record(item)?.[key] : item;
		if (typeof value === "string" && isValidSyntax(normalizeEmail(value))) {
			out.push(normalizeEmail(value));
		}
	}
	return out;
}

/**
 * The feedback in one SES notification (identity notifications use
 * `notificationType`, configuration-set events use `eventType`).
 * Received mail is not feedback and gives null.
 */
export function sesFeedback(message: unknown): FeedbackEvent | null {
	const body = record(message);
	if (!body) {
		return null;
	}
	const type = body.notificationType ?? body.eventType;
	if (type === "Bounce") {
		const bounce = record(body.bounce);
		return {
			kind: "bounce",
			permanent: bounce?.bounceType === "Permanent",
			providerId: null,
			recipients: addresses(bounce?.bouncedRecipients, "emailAddress"),
			source: "ses",
		};
	}
	if (type === "Complaint") {
		const complaint = record(body.complaint);
		return {
			kind: "complaint",
			permanent: false,
			providerId: null,
			recipients: addresses(complaint?.complainedRecipients, "emailAddress"),
			source: "ses",
		};
	}
	if (type === "Delivery") {
		const delivery = record(body.delivery);
		return {
			kind: "delivered",
			permanent: false,
			providerId: null,
			recipients: addresses(delivery?.recipients, null),
			source: "ses",
		};
	}
	return null;
}

const USESEND_KINDS: Record<string, FeedbackKind> = {
	"email.bounced": "bounce",
	"email.complained": "complaint",
	"email.delivered": "delivered",
};

/** The feedback in one useSend webhook envelope, or null for other events. */
export function feedbackFromUseSend(envelope: unknown): FeedbackEvent | null {
	const body = record(envelope);
	const kind = typeof body?.type === "string" ? USESEND_KINDS[body.type] : null;
	const data = record(body?.data);
	if (!(kind && data)) {
		return null;
	}
	const bounce = record(data.bounce);
	return {
		kind,
		permanent: kind === "bounce" && bounce?.type === "Permanent",
		providerId: typeof data.id === "string" ? data.id : null,
		recipients: addresses(data.to, null),
		source: "usesend",
	};
}

async function findMessage(
	store: OutreachStore,
	event: FeedbackEvent,
	recipient: string
): Promise<OutreachMessageRecord | null> {
	if (event.providerId) {
		const byId = await store.findMessageByProviderId(event.providerId);
		if (byId) {
			return byId;
		}
	}
	return store.latestMessageTo(hashEmail(recipient));
}

function statusFor(event: FeedbackEvent): MessageStatus | null {
	if (event.kind === "complaint") {
		return "complained";
	}
	if (event.kind === "delivered") {
		return "delivered";
	}
	// A soft bounce may still deliver; only a hard one counts as bounced.
	return event.permanent ? "bounced" : null;
}

export interface FeedbackResult {
	matched: number;
	paused: string | null;
	suppressed: number;
}

/** Applies one feedback event. Safe to run twice for the same event. */
export async function applyFeedback(
	store: OutreachStore,
	event: FeedbackEvent,
	now: Date
): Promise<FeedbackResult> {
	const status = statusFor(event);
	let matched = 0;
	let suppressed = 0;
	for (const recipient of event.recipients) {
		const message = await findMessage(store, event, recipient);
		if (
			message &&
			status &&
			STATUS_RANK[status] > STATUS_RANK[message.status]
		) {
			await store.updateMessage(message.id, { status });
		}
		if (message) {
			matched++;
		}
		if (status === "bounced" || status === "complained") {
			await suppressAddress(store, {
				by: null,
				email: recipient,
				reason: status === "bounced" ? "bounce" : "complaint",
				withDomain: status === "complained",
			});
			suppressed++;
		} else if (event.kind === "bounce") {
			await store.logEvent(
				"soft-bounce",
				`${maskEmail(recipient)} (${event.source}), not suppressed`
			);
		}
	}
	const paused =
		status === "bounced" || status === "complained"
			? await enforceAutoPause(store, now)
			: null;
	return { matched, paused, suppressed };
}
