/**
 * Reading a webhook body of the provider (useSend): which event it reports
 * and about which email. Nothing here reads or writes the database, so the
 * deals webhook reads its bodies with it too. What an event changes for the
 * newsletter is in provider-events.ts.
 */
import { z } from "zod";

const MAX_PROVIDER_ID_LENGTH = 200;
const MAX_TYPE_LENGTH = 100;

const providerEventSchema = z.object({
	id: z.string().min(1).max(MAX_PROVIDER_ID_LENGTH).optional(),
	type: z.string().max(MAX_TYPE_LENGTH),
	data: z.object({
		id: z.string().min(1).max(MAX_PROVIDER_ID_LENGTH),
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
	 * The `id` of the webhook body: useSend's id of the call, the same on
	 * each of its tries. An id that was applied before is not applied again.
	 * Null when the body has none.
	 */
	eventId: string | null;
	/** For a bounce: true only for a permanent one. */
	hard: boolean;
	kind: ProviderEventKind;
	/** The provider's id of the email, as stored on the delivery row. */
	providerId: string;
	/**
	 * For a failed email: what the reader becomes. useSend suppresses an
	 * address after a bounce or a spam report; a manual suppression, a
	 * rejected or a failed email leaves the reader as they are.
	 */
	readerStatus: "bounced" | "complained" | null;
}

const EVENT_KINDS: Record<string, ProviderEventKind> = {
	"email.delivered": "delivered",
	"email.bounced": "bounced",
	"email.complained": "complained",
	"email.failed": "failed",
	"email.rejected": "failed",
	"email.suppressed": "failed",
};
// useSend names a bounce Permanent, Transient or Undetermined. Only a
// permanent one takes the reader off the list.
const PERMANENT_BOUNCE = "permanent";
const SUPPRESSION_STATUS: Record<string, "bounced" | "complained"> = {
	bounce: "bounced",
	complaint: "complained",
};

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
	const suppression = data.suppression?.type?.toLowerCase() ?? "";
	return {
		eventId: id ?? null,
		kind,
		providerId: data.id,
		hard:
			kind !== "bounced" ||
			data.bounce?.type?.toLowerCase() === PERMANENT_BOUNCE,
		readerStatus:
			type === "email.suppressed" &&
			Object.hasOwn(SUPPRESSION_STATUS, suppression)
				? (SUPPRESSION_STATUS[suppression] ?? null)
				: null,
	};
}
