/**
 * Reading a webhook body of the provider (useSend): which event it reports
 * and about which email. Nothing here reads or writes the database. What an
 * event changes for the newsletter is in provider-events.ts.
 *
 * useSend's bodies (docs.usesend.com, guides "Webhooks", and the types of
 * packages/lib/src/webhook/webhook-events.ts of useSend) carry the id of the
 * call in `id`, the same on each of its tries, the event in `type`, the
 * email's id in `data.id` and the recipients in `data.to`. A bounce has
 * `data.bounce.type` ("Permanent", "Transient" or "Undetermined"); a
 * suppression has `data.suppression.type` ("Bounce", "Complaint" or
 * "Manual").
 */
import { z } from "zod";
import { isValidAddress, normalizeAddress } from "./addresses.ts";

const MAX_PROVIDER_ID_LENGTH = 200;
const MAX_TYPE_LENGTH = 100;
const MAX_EVENT_ID_LENGTH = 256;
const MAX_ADDRESS_LENGTH = 320;
/** A newsletter email has one recipient; more than this are not read. */
const MAX_RECIPIENTS = 10;

const providerEventSchema = z.object({
	// Read by eventIdOf: an odd call id must not cost the event.
	id: z.unknown().optional(),
	type: z.string().max(MAX_TYPE_LENGTH),
	data: z.object({
		id: z.string().min(1).max(MAX_PROVIDER_ID_LENGTH),
		// Read by recipientsOf: a recipient list of an odd shape must not
		// cost the event its email id.
		to: z.unknown().optional(),
		bounce: z
			.object({ type: z.string().max(MAX_TYPE_LENGTH) })
			.partial()
			.optional(),
		suppression: z
			.object({ type: z.string().max(MAX_TYPE_LENGTH) })
			.partial()
			.optional(),
	}),
});

export type ProviderEventKind =
	| "bounced"
	| "complained"
	| "delivered"
	| "failed";

export interface ProviderEvent {
	/**
	 * The id of the webhook call (the body's `id`, also the X-UseSend-Call
	 * header), the same on each of its tries. An id that was applied before
	 * is not applied again. Null when the body had none.
	 */
	eventId: string | null;
	/** For a bounce: true only for a permanent one. */
	hard: boolean;
	kind: ProviderEventKind;
	/** The provider's id of the email, as stored on the delivery row. */
	providerId: string;
	/**
	 * For a failed email: what the reader becomes. useSend suppresses an
	 * address that bounced hard or reported spam before (email.suppressed,
	 * with the reason in suppression.type); any other failure (a refused
	 * email, a quota) leaves the reader as they are.
	 */
	readerStatus: "bounced" | "complained" | null;
	/**
	 * The addresses the email went to, normalised and valid only. When no
	 * delivery and no confirmation email has the provider's id (a delivery
	 * marked sent after the provider already had it, a test email), a
	 * bounce or a spam report finds the reader by these.
	 */
	recipients: string[];
}

const EVENT_KINDS: Record<string, ProviderEventKind> = {
	"email.delivered": "delivered",
	"email.bounced": "bounced",
	"email.complained": "complained",
	"email.failed": "failed",
	"email.rejected": "failed",
	"email.suppressed": "failed",
};
// A suppression for a spam report keeps that reason on the reader.
const COMPLAINT_SUPPRESSION = "complaint";
// Only a permanent bounce takes the reader off the list.
const PERMANENT_BOUNCE = "permanent";

/**
 * The valid recipients of `data.to` (an address or a list of them),
 * normalised, each once. Anything else reads as none.
 */
function recipientsOf(to: unknown): string[] {
	if (typeof to === "string") {
		return recipientsOf([to]);
	}
	if (!Array.isArray(to)) {
		return [];
	}
	const addresses = to
		.slice(0, MAX_RECIPIENTS)
		.filter(
			(value): value is string =>
				typeof value === "string" && value.length <= MAX_ADDRESS_LENGTH
		)
		.map(normalizeAddress)
		.filter(isValidAddress);
	return [...new Set(addresses)];
}

function eventIdOf(value: unknown): string | null {
	const id = typeof value === "string" ? value.trim() : "";
	return id && id.length <= MAX_EVENT_ID_LENGTH ? id : null;
}

function suppressedAs(type: string | undefined): "bounced" | "complained" {
	return type?.toLowerCase() === COMPLAINT_SUPPRESSION
		? "complained"
		: "bounced";
}

/**
 * The event a verified webhook body reports, or null for one this list does
 * not act on. useSend's own opened and clicked events are ignored on
 * purpose: the issue counts its opens and clicks itself, and counting both
 * would count every open twice.
 */
export function providerEventOf(body: string): ProviderEvent | null {
	let raw: unknown;
	try {
		raw = JSON.parse(body);
	} catch {
		return null;
	}
	const parsed = providerEventSchema.safeParse(raw);
	if (!parsed.success) {
		return null;
	}
	const { id, type, data } = parsed.data;
	const kind = Object.hasOwn(EVENT_KINDS, type) ? EVENT_KINDS[type] : undefined;
	if (!kind) {
		return null;
	}
	return {
		eventId: eventIdOf(id),
		kind,
		providerId: data.id,
		recipients: recipientsOf(data.to),
		hard:
			kind !== "bounced" ||
			data.bounce?.type?.toLowerCase() === PERMANENT_BOUNCE,
		readerStatus:
			type === "email.suppressed" ? suppressedAs(data.suppression?.type) : null,
	};
}
