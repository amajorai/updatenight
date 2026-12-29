import { createHmac, randomBytes } from "node:crypto";
import { openSecret, sealSecret } from "../secret-box.ts";

/**
 * How a webhook is signed: HMAC-SHA256 with the secret of the webhook over
 * `<timestamp>.<body>`, so the receiver can tell that Update Night sent this
 * exact body, and when.
 */

const SECRET_PREFIX = "whsec_";
const SECRET_BYTES = 32;
const SEAL_PURPOSE = "event-webhook";
const USER_AGENT = "UpdateNight-Webhooks/1.0 (+https://app.updatenight.com)";

export function newWebhookSecret(): string {
	return `${SECRET_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
}

export function sealWebhookSecret(secret: string, key: string): string {
	return sealSecret(secret, key, SEAL_PURPOSE);
}

export function openWebhookSecret(sealed: string, key: string): string {
	return openSecret(sealed, key, SEAL_PURPOSE);
}

/** The value of UpdateNight-Signature; the time is in whole seconds. */
export function signatureHeader(
	secret: string,
	body: string,
	timestamp: number
): string {
	const signature = createHmac("sha256", secret)
		.update(`${timestamp}.${body}`)
		.digest("hex");
	return `t=${timestamp},v1=${signature}`;
}

export function webhookHeaders(input: {
	body: string;
	deliveryId: string;
	event: string;
	now: Date;
	secret: string;
}): Record<string, string> {
	return {
		"content-type": "application/json",
		"user-agent": USER_AGENT,
		"UpdateNight-Delivery": input.deliveryId,
		"UpdateNight-Event": input.event,
		"UpdateNight-Signature": signatureHeader(
			input.secret,
			input.body,
			Math.floor(input.now.getTime() / 1000)
		),
	};
}
