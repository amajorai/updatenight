/**
 * What the provider's delivery events of an email (useSend: delivered,
 * bounced, complained, failed) change: the delivery row, the issue numbers
 * and, for bounces and complaints, the reader. The route checks the
 * signature first and reads the body with provider-event-body.ts. The
 * list's own opens and clicks are in events.ts.
 *
 * A confirmation email has no delivery row. Its reader is found by the
 * provider's id of the email, which confirmation-requests.ts keeps on the
 * reader row, and only what the event means for the reader is written.
 * When no row has the id at all, a bounce, spam report or suppression finds
 * the reader by the event's recipient address.
 *
 * Every count moves on a change of the row only (a filter on the old
 * value), so a replayed webhook event counts once.
 */
import {
	NewsletterDelivery,
	NewsletterIssue,
	NewsletterSubscriber,
} from "@updatenight/db";
import { type EventDeps, HANDED_OVER } from "./events.ts";
import { refuseMailbox } from "./mailbox-limits.ts";
import type { ProviderEvent } from "./provider-event-body.ts";
import { rememberWebhookEvent, webhookEventApplied } from "./webhook-events.ts";

/** The states of an email a bounce or a failure can still be applied to. */
const OPEN_STATES = ["sent", "delivered"];
/** The states a spam report applies to: it can still follow a bounce. */
const OPEN_OR_BOUNCED = [...OPEN_STATES, "bounced"];

interface EventDelivery {
	_id: unknown;
	issueId: unknown;
	status: string;
	subscriberId: unknown;
}

async function applyDelivered(row: EventDelivery, now: Date): Promise<boolean> {
	const moved = await NewsletterDelivery.updateOne(
		{ _id: row._id, status: "sent" },
		{ $set: { status: "delivered", deliveredAt: now } }
	);
	if (!moved.modifiedCount) {
		return false;
	}
	await NewsletterIssue.updateOne(
		{ _id: row.issueId },
		{ $inc: { "stats.delivered": 1 } }
	);
	return true;
}

async function applyBounce(
	row: EventDelivery,
	hard: boolean,
	now: Date
): Promise<boolean> {
	if (!hard) {
		// The reader stays; the row keeps a note for the admin.
		await NewsletterDelivery.updateOne(
			{ _id: row._id, status: { $in: OPEN_STATES } },
			{ $set: { error: "Temporary bounce" } }
		);
		return false;
	}
	// "bounced" as well: a try that stopped before this fix marked the reader
	// last, and its next try finishes that here.
	if (OPEN_OR_BOUNCED.includes(row.status)) {
		await markReader(row.subscriberId, "bounced", now);
	}
	const before = await NewsletterDelivery.findOneAndUpdate(
		{ _id: row._id, status: { $in: OPEN_STATES } },
		{ $set: { status: "bounced", bouncedAt: now } }
	)
		.select("status")
		.lean<{ status: string } | null>();
	if (!before) {
		return false;
	}
	await NewsletterIssue.updateOne(
		{ _id: row.issueId },
		{
			$inc: {
				"stats.bounced": 1,
				// It was counted as delivered, and it was not.
				...(before.status === "delivered" ? { "stats.delivered": -1 } : {}),
			},
		}
	);
	return true;
}

async function applyComplaint(row: EventDelivery, now: Date): Promise<boolean> {
	// A spam report is the strongest unsubscribe there is, and it is final.
	// It applies to an email in every state this function is called for.
	await markReader(row.subscriberId, "complained", now);
	const before = await NewsletterDelivery.findOneAndUpdate(
		{ _id: row._id, status: { $in: OPEN_OR_BOUNCED } },
		{ $set: { status: "complained", complainedAt: now } }
	)
		.select("status")
		.lean<{ status: string } | null>();
	if (!before) {
		return false;
	}
	await NewsletterIssue.updateOne(
		{ _id: row.issueId },
		{
			$inc: {
				"stats.complained": 1,
				// Events can arrive out of order: a spam report means the email
				// was delivered, even when its delivered event comes later (and
				// is then ignored, as the row is no longer "sent").
				...(before.status === "sent" ? { "stats.delivered": 1 } : {}),
			},
		}
	);
	return true;
}

/**
 * Takes a reader off the list for good after a bounce or a spam report.
 * True when the reader changed.
 *
 * Always called before the delivery row moves. A try that stops after this
 * write is sent again by the provider and finds the row unmoved, so it
 * applies in full; a try that stops later has the reader marked already.
 * The other order lost the reader: the next try found the row moved,
 * changed nothing, and the address stayed on the list. Marking twice
 * changes nothing.
 *
 * A spam report is also a no for the whole mailbox: one inbox has many
 * spellings, and anybody can type another one into the form. The mailbox
 * is closed first (mailbox-limits.ts), for the same reason as above: a try
 * that stops in between leaves it closed, and the next try marks the
 * reader.
 *
 * Only the first report closes it. A reader who is "complained" already
 * had the mailbox closed before that mark was written, and the owner may
 * have opened it since (a link mailed to the address, or its verified
 * account): the same report coming again must not take that yes back.
 */
async function markReader(
	subscriberId: unknown,
	status: "bounced" | "complained",
	now: Date
): Promise<boolean> {
	if (status === "complained") {
		const reader = await NewsletterSubscriber.findById(subscriberId)
			.select("email status")
			.lean<{ email: string; status: string } | null>();
		if (reader && reader.status !== "complained") {
			await refuseMailbox(reader.email, now);
		}
	}
	const marked = await NewsletterSubscriber.updateOne(
		// A complaint that came first stays a complaint.
		status === "bounced"
			? { _id: subscriberId, status: { $nin: ["bounced", "complained"] } }
			: { _id: subscriberId, status: { $ne: "complained" } },
		{
			$set:
				status === "bounced"
					? { status, bouncedAt: now }
					: { status, complainedAt: now },
		}
	);
	return marked.modifiedCount > 0;
}

async function applyFailed(
	row: EventDelivery,
	readerStatus: ProviderEvent["readerStatus"],
	now: Date
): Promise<boolean> {
	if (readerStatus && OPEN_STATES.includes(row.status)) {
		await markReader(row.subscriberId, readerStatus, now);
	}
	const before = await NewsletterDelivery.findOneAndUpdate(
		{ _id: row._id, status: { $in: OPEN_STATES } },
		{ $set: { status: "failed", error: "The provider did not deliver it" } }
	)
		.select("status")
		.lean<{ status: string } | null>();
	if (!before) {
		return false;
	}
	await NewsletterIssue.updateOne(
		{ _id: row.issueId },
		{
			$inc: {
				"stats.failed": 1,
				...(before.status === "delivered" ? { "stats.delivered": -1 } : {}),
			},
		}
	);
	return true;
}

/** What an event makes of the reader of its email, or null for nothing. */
function readerVerdict(event: ProviderEvent): ProviderEvent["readerStatus"] {
	if (event.kind === "complained") {
		return "complained";
	}
	if (event.kind === "bounced") {
		return event.hard ? "bounced" : null;
	}
	return event.kind === "failed" ? event.readerStatus : null;
}

/**
 * Applies an event of a confirmation email: a permanent bounce, a spam
 * report or the provider's suppression after one takes the reader off for
 * good, as it does for an issue. There is no delivery row and no issue to
 * count on. True when the reader changed.
 */
async function applyToConfirmation(
	event: ProviderEvent,
	now: Date
): Promise<boolean> {
	const status = readerVerdict(event);
	if (!status) {
		return false;
	}
	const reader = await NewsletterSubscriber.findOne({
		confirmProviderIds: event.providerId,
	})
		.select("_id")
		.lean<{ _id: unknown } | null>();
	if (reader) {
		return markReader(reader._id, status, now);
	}
	return await applyToRecipients(event.recipients, status, now);
}

/**
 * The last way to the reader: by the address the event names. A delivery
 * the provider already had when it was handed over again is marked sent
 * without the provider's id, and a test email has no delivery row, so a
 * bounce or spam report of either matches no id. The reader with that
 * address (stored normalised) is marked all the same. True when one
 * changed.
 */
async function applyToRecipients(
	recipients: readonly string[],
	status: "bounced" | "complained",
	now: Date
): Promise<boolean> {
	if (recipients.length === 0) {
		return false;
	}
	const readers = await NewsletterSubscriber.find({
		email: { $in: [...recipients] },
	})
		.select("_id")
		.lean<{ _id: unknown }[]>();
	let changed = false;
	for (const row of readers) {
		changed = (await markReader(row._id, status, now)) || changed;
	}
	return changed;
}

/**
 * Applies one verified provider event. True when something changed; false
 * for an email this list did not send, or an event that was applied before.
 */
async function applyToDelivery(
	event: ProviderEvent,
	now: Date
): Promise<boolean> {
	const row = await NewsletterDelivery.findOne({
		providerId: event.providerId,
		status: HANDED_OVER,
	})
		.select("issueId subscriberId status")
		.lean<EventDelivery | null>();
	if (!row) {
		return applyToConfirmation(event, now);
	}
	if (event.kind === "delivered") {
		return applyDelivered(row, now);
	}
	if (event.kind === "bounced") {
		return applyBounce(row, event.hard, now);
	}
	if (event.kind === "failed") {
		return applyFailed(row, event.readerStatus, now);
	}
	return applyComplaint(row, now);
}

/**
 * Applies a verified provider event once: true when it changed a delivery.
 * An event id that was applied before gives false. The id is remembered
 * only after the change is written (webhook-events.ts), so a failure
 * half-way leaves the event open for the provider's next try.
 */
export async function applyProviderEvent(
	event: ProviderEvent,
	deps: Pick<EventDeps, "now"> = {}
): Promise<boolean> {
	const now = deps.now ?? new Date();
	const { eventId } = event;
	if (eventId && (await webhookEventApplied(eventId))) {
		return false;
	}
	const applied = await applyToDelivery(event, now);
	if (applied && eventId) {
		await rememberWebhookEvent(eventId, now);
	}
	return applied;
}
