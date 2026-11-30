/**
 * Checks the signature of an email provider webhook (bounces and
 * complaints). Resend signs with the Svix scheme, which is the same
 * Standard Webhooks scheme the Polar webhook uses: HMAC-SHA256 over
 * `<id>.<timestamp>.<raw body>` with the base64 key behind the `whsec_`
 * prefix, sent as `v1,<base64 signature>`.
 *
 * Everything fails closed: no secret, a secret in another shape, a missing
 * header, a timestamp outside the tolerance or a signature that does not
 * match all give false, and the caller answers the same for each.
 */
import { createHmac } from "node:crypto";
import { constantTimeEqual } from "@updatenight/db/deal-tokens";

/** The env name of the signing secret of the email events webhook. */
export const EMAIL_WEBHOOK_SECRET_ENV = "DEALS_EMAIL_WEBHOOK_SECRET";

/** A delivery older or newer than this is refused (replay protection). */
export const EMAIL_WEBHOOK_TOLERANCE_SECONDS = 300;

const SECRET_PREFIX = "whsec_";
const MIN_KEY_BYTES = 16;
const MAX_ID_LENGTH = 256;
const MAX_SIGNATURES = 8;
const SIGNATURE_VERSION = "v1";
const MS_PER_SECOND = 1000;
const TIMESTAMP_RE = /^[1-9]\d{0,11}$/;
const ID_RE = /^[\x21-\x7e]+$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const SIGNATURE_SEPARATOR_RE = / +/;

export interface SignedDelivery {
	/** The raw request body, exactly as it was received. */
	body: string;
	/** The `svix-id` (or `webhook-id`) header. */
	id: string | undefined;
	now: Date;
	/** The signing secret, `whsec_...`. */
	secret: string | undefined;
	/** The `svix-signature` (or `webhook-signature`) header. */
	signature: string | undefined;
	/** The `svix-timestamp` (or `webhook-timestamp`) header, in seconds. */
	timestamp: string | undefined;
}

function signingKey(secret: string | undefined): Buffer | null {
	const value = secret?.trim();
	if (!value?.startsWith(SECRET_PREFIX)) {
		return null;
	}
	const encoded = value.slice(SECRET_PREFIX.length);
	if (!BASE64_RE.test(encoded)) {
		return null;
	}
	const key = Buffer.from(encoded, "base64");
	return key.length >= MIN_KEY_BYTES ? key : null;
}

function withinTolerance(timestamp: string, now: Date): boolean {
	if (!TIMESTAMP_RE.test(timestamp)) {
		return false;
	}
	const sentAt = Number(timestamp) * MS_PER_SECOND;
	const drift = Math.abs(now.getTime() - sentAt);
	return (
		Number.isFinite(drift) &&
		drift <= EMAIL_WEBHOOK_TOLERANCE_SECONDS * MS_PER_SECOND
	);
}

/** True only for a delivery that the holder of the secret signed just now. */
export function isSignedDelivery(delivery: SignedDelivery): boolean {
	const key = signingKey(delivery.secret);
	const { id, timestamp, signature } = delivery;
	if (!(key && id && timestamp && signature)) {
		return false;
	}
	if (id.length > MAX_ID_LENGTH || !ID_RE.test(id)) {
		return false;
	}
	if (!withinTolerance(timestamp, delivery.now)) {
		return false;
	}
	const expected = createHmac("sha256", key)
		.update(`${id}.${timestamp}.${delivery.body}`)
		.digest();
	// A header may list several signatures (key rotation). Each one is
	// compared in constant time and none ends the loop early.
	let valid = false;
	const candidates = signature
		.split(SIGNATURE_SEPARATOR_RE)
		.slice(0, MAX_SIGNATURES);
	for (const candidate of candidates) {
		const [version, encoded] = candidate.split(",");
		if (version !== SIGNATURE_VERSION || !encoded) {
			continue;
		}
		if (!BASE64_RE.test(encoded)) {
			continue;
		}
		if (constantTimeEqual(expected, Buffer.from(encoded, "base64"))) {
			valid = true;
		}
	}
	return valid;
}

/** The delivery of a request, reading either header family. */
export function deliveryOf(
	headers: Headers,
	body: string,
	secret: string | undefined,
	now: Date
): SignedDelivery {
	return {
		body,
		secret,
		now,
		id: headers.get("svix-id") ?? headers.get("webhook-id") ?? undefined,
		timestamp:
			headers.get("svix-timestamp") ??
			headers.get("webhook-timestamp") ??
			undefined,
		signature:
			headers.get("svix-signature") ??
			headers.get("webhook-signature") ??
			undefined,
	};
}

export type EmailEventKind = "bounced" | "complained";

export interface EmailEvent {
	kind: EmailEventKind;
	/** The provider's id of the email, as stored on the OutboundEmail row. */
	providerId: string;
}

const EVENT_KINDS: Record<string, EmailEventKind> = {
	"email.bounced": "bounced",
	"email.complained": "complained",
};
const MAX_PROVIDER_ID_LENGTH = 200;

/**
 * The bounce or complaint a verified body reports, or null for any other
 * event (sent, delivered, opened and so on change nothing here).
 */
export function emailEventOf(body: string): EmailEvent | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		return null;
	}
	if (!parsed || typeof parsed !== "object") {
		return null;
	}
	const { type, data } = parsed as { data?: unknown; type?: unknown };
	const kind =
		typeof type === "string" && Object.hasOwn(EVENT_KINDS, type)
			? EVENT_KINDS[type]
			: undefined;
	if (!(kind && data && typeof data === "object")) {
		return null;
	}
	const providerId = (data as { email_id?: unknown }).email_id;
	if (
		typeof providerId !== "string" ||
		!providerId ||
		providerId.length > MAX_PROVIDER_ID_LENGTH
	) {
		return null;
	}
	return { kind, providerId };
}
