/**
 * Checks the signature of a useSend webhook call (docs.usesend.com, guides
 * "Webhooks"; the signer is apps/web/src/server/service/webhook-service.ts
 * of useSend). useSend signs `<timestamp>.<raw body>` with HMAC-SHA256,
 * keyed by the whole `whsec_...` secret as it is shown in its dashboard,
 * and sends:
 *
 * - X-UseSend-Signature  `v1=<hex digest>`
 * - X-UseSend-Timestamp  the time of the call in milliseconds
 * - X-UseSend-Call       the id of the call, the same on each of its tries
 *                        (it is also the `id` of the body, which is signed)
 *
 * Everything fails closed: no secret, a secret in another shape, a missing
 * header, a timestamp outside the tolerance or a signature that does not
 * match all give false, and the caller answers the same for each.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** A call older or newer than this is refused (replay protection). */
export const USESEND_WEBHOOK_TOLERANCE_MS = 5 * 60 * 1000;

const SECRET_PREFIX = "whsec_";
const MIN_SECRET_LENGTH = SECRET_PREFIX.length + 16;
const MAX_SECRET_LENGTH = 512;
const SIGNATURE_PREFIX = "v1=";
const SIGNATURE_RE = /^v1=[0-9a-f]{64}$/;
const TIMESTAMP_RE = /^[1-9]\d{0,15}$/;

export interface UseSendDelivery {
	/** The raw request body, exactly as it was received. */
	body: string;
	now: Date;
	/** The signing secret, `whsec_...`. */
	secret: string | undefined;
	/** The X-UseSend-Signature header. */
	signature: string | undefined;
	/** The X-UseSend-Timestamp header, in milliseconds. */
	timestamp: string | undefined;
}

function usableSecret(secret: string | undefined): string | null {
	const value = secret?.trim();
	if (
		!value?.startsWith(SECRET_PREFIX) ||
		value.length < MIN_SECRET_LENGTH ||
		value.length > MAX_SECRET_LENGTH
	) {
		return null;
	}
	return value;
}

function withinTolerance(timestamp: string, now: Date): boolean {
	if (!TIMESTAMP_RE.test(timestamp)) {
		return false;
	}
	const drift = Math.abs(now.getTime() - Number(timestamp));
	return Number.isFinite(drift) && drift <= USESEND_WEBHOOK_TOLERANCE_MS;
}

/** The signature useSend puts on a body at a time. */
export function signatureOfUseSendCall(
	secret: string,
	timestamp: string,
	body: string
): string {
	const digest = createHmac("sha256", secret)
		.update(`${timestamp}.${body}`)
		.digest("hex");
	return `${SIGNATURE_PREFIX}${digest}`;
}

/** True only for a call that the holder of the secret signed just now. */
export function isUseSendDelivery(delivery: UseSendDelivery): boolean {
	const secret = usableSecret(delivery.secret);
	const { timestamp } = delivery;
	const signature = delivery.signature?.trim().toLowerCase();
	if (!(secret && timestamp && signature)) {
		return false;
	}
	if (
		!(SIGNATURE_RE.test(signature) && withinTolerance(timestamp, delivery.now))
	) {
		return false;
	}
	const expected = Buffer.from(
		signatureOfUseSendCall(secret, timestamp, delivery.body),
		"utf8"
	);
	const received = Buffer.from(signature, "utf8");
	return (
		expected.length === received.length && timingSafeEqual(expected, received)
	);
}

/** The signed parts of a request. */
export function deliveryOfUseSendCall(
	headers: Headers,
	body: string,
	secret: string | undefined,
	now: Date
): UseSendDelivery {
	return {
		body,
		secret,
		now,
		signature: headers.get("x-usesend-signature") ?? undefined,
		timestamp: headers.get("x-usesend-timestamp") ?? undefined,
	};
}
