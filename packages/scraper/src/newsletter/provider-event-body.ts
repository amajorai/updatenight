/**
 * Reading a webhook body of the provider (Resend): which event it reports
 * and about which email. Nothing here reads or writes the database. What an
 * event changes for the newsletter is in provider-events.ts.
 *
 * Resend's bodies (resend.com/docs/webhooks/emails/bounced and the pages
 * next to it) carry `type` and `data.email_id`; a bounce has
 * `data.bounce.type` ("Permanent", "Temporary" and so on). The id of the
 * event is not in the body: it is the `svix-id` header, the same on each of
 * Resend's tries, and the route passes it in.
 */
import { z } from "zod";

const MAX_PROVIDER_ID_LENGTH = 200;
const MAX_TYPE_LENGTH = 100;
const MAX_EVENT_ID_LENGTH = 256;

const providerEventSchema = z.object({
	type: z.string().max(MAX_TYPE_LENGTH),
	data: z.object({
		email_id: z.string().min(1).max(MAX_PROVIDER_ID_LENGTH),
		bounce: z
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
	 * The id of the webhook call (`svix-id`), the same on each of its tries.
	 * An id that was applied before is not applied again. Null when the
	 * request had none.
	 */
	eventId: string | null;
	/** For a bounce: true only for a permanent one. */
	hard: boolean;
	kind: ProviderEventKind;
	/** The provider's id of the email, as stored on the delivery row. */
	providerId: string;
	/**
	 * For a failed email: what the reader becomes. Resend suppresses an
	 * address that bounced hard or reported spam before (email.suppressed);
	 * any other failure (a refused key, a quota) leaves the reader as they
	 * are.
	 */
	readerStatus: "bounced" | "complained" | null;
}

const EVENT_KINDS: Record<string, ProviderEventKind> = {
	"email.delivered": "delivered",
	"email.bounced": "bounced",
	"email.complained": "complained",
	"email.failed": "failed",
	"email.suppressed": "failed",
};
// Only a permanent bounce takes the reader off the list.
const PERMANENT_BOUNCE = "permanent";

function eventIdOf(value: string | null | undefined): string | null {
	const id = value?.trim();
	return id && id.length <= MAX_EVENT_ID_LENGTH ? id : null;
}

/**
 * The event a verified webhook body reports, or null for one this list does
 * not act on. Resend's own opened and clicked events are ignored on
 * purpose: the issue counts its opens and clicks itself, and counting both
 * would count every open twice.
 */
export function providerEventOf(
	body: string,
	eventId: string | null = null
): ProviderEvent | null {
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
	const { type, data } = parsed.data;
	const kind = Object.hasOwn(EVENT_KINDS, type) ? EVENT_KINDS[type] : undefined;
	if (!kind) {
		return null;
	}
	return {
		eventId: eventIdOf(eventId),
		kind,
		providerId: data.email_id,
		hard:
			kind !== "bounced" ||
			data.bounce?.type?.toLowerCase() === PERMANENT_BOUNCE,
		readerStatus: type === "email.suppressed" ? "bounced" : null,
	};
}
