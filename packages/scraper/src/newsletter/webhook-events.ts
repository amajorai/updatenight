/**
 * The Resend webhook events already applied, by their id. The id is the
 * `svix-id` header of the call: it stays the same on each of Resend's tries
 * and on a replay from its dashboard, while the timestamp and the signature
 * are new each time. An id that changed something once is never applied
 * again.
 *
 * The id is written after the event was applied, not before: a server that
 * stops half-way leaves no id behind, so Resend's next try applies the
 * event again. provider-events.ts takes the reader off the list before it
 * moves the delivery row, so a try that stops in between never leaves a
 * bounced or reported address on the list; the state filters make the half
 * that was done a no-op. What such a stop can still lose is one count in
 * the issue numbers. An id that changed nothing is not kept either, so a
 * later try can still apply it.
 *
 * An id is kept for a week (a TTL index removes it), far past Resend's
 * last try and the 5 minute signature window.
 */
import { NewsletterDelivery } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";

export const WEBHOOK_EVENTS_COLLECTION = "newsletter_webhook_events";

/** How long an event id is remembered. */
export const WEBHOOK_EVENT_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

interface AppliedEvent {
	_id: string;
	appliedAt: Date;
	expiresAt: Date;
}

let expiryIndex: Promise<void> | null = null;

function appliedEvents() {
	return NewsletterDelivery.db.collection<AppliedEvent>(
		WEBHOOK_EVENTS_COLLECTION
	);
}

/** Builds the TTL index once per process. A failure is tried again later. */
function ensureExpiryIndex(): Promise<void> {
	expiryIndex ??= appliedEvents()
		.createIndex(
			{ expiresAt: 1 },
			{ expireAfterSeconds: 0, name: "expiresAt_ttl" }
		)
		.then(
			() => undefined,
			() => {
				// Old ids then stay until the next try; taking events goes on.
				expiryIndex = null;
			}
		);
	return expiryIndex;
}

/** True for an event id that was applied before. */
export async function webhookEventApplied(eventId: string): Promise<boolean> {
	const seen = await appliedEvents().countDocuments(
		{ _id: eventId },
		{ limit: 1 }
	);
	return seen > 0;
}

/** Remembers an event id that changed something. Safe to call twice. */
export async function rememberWebhookEvent(
	eventId: string,
	now: Date
): Promise<void> {
	await ensureExpiryIndex();
	try {
		await appliedEvents().insertOne({
			_id: eventId,
			appliedAt: now,
			expiresAt: new Date(now.getTime() + WEBHOOK_EVENT_KEEP_MS),
		});
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
}
