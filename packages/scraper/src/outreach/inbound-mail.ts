/**
 * The signed post of our Cloudflare Email Worker
 * (scripts/ops/outreach-mail-worker.ts): the raw bytes of one received mail,
 * with the time in milliseconds and an HMAC-SHA256 over "<time>.<bytes>" in
 * the headers. Both files hold the same rules and the same test vector,
 * because the Worker runs alone and imports nothing from this repo.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { parseMime } from "./mime.ts";

export const MAIL_TIMESTAMP_HEADER = "x-outreach-timestamp";
export const MAIL_SIGNATURE_HEADER = "x-outreach-signature";
/** The Worker cuts a longer mail here; a longer post is refused. */
export const MAX_MAIL_BYTES = 1024 * 1024;

const TOLERANCE_MS = 5 * 60 * 1000;
const TIMESTAMP_RE = /^\d{13}$/;
const SIGNATURE_RE = /^v1=([0-9a-f]{64})$/;

/** True for a time at most five minutes away from now. */
export function freshMailTimestamp(
	timestamp: string | undefined,
	now: Date
): timestamp is string {
	return (
		timestamp !== undefined &&
		TIMESTAMP_RE.test(timestamp) &&
		Math.abs(now.getTime() - Number(timestamp)) <= TOLERANCE_MS
	);
}

/** True when the signature is that of these bytes at this time. */
export function verifyMailSignature(input: {
	body: Uint8Array;
	secret: string;
	signature: string | undefined;
	timestamp: string;
}): boolean {
	const given = SIGNATURE_RE.exec(input.signature ?? "")?.[1];
	if (!given) {
		return false;
	}
	const expected = createHmac("sha256", input.secret)
		.update(`${input.timestamp}.`)
		.update(input.body)
		.digest();
	return timingSafeEqual(expected, Buffer.from(given, "hex"));
}

/**
 * One id per mail, so a mail that is delivered twice counts once: the hash
 * of its Message-ID, or of all its bytes when it has none.
 */
export function inboundMailId(raw: Uint8Array): string {
	const messageId = parseMime(raw).messageId?.trim();
	return `cf-${createHash("sha256")
		.update(messageId || raw)
		.digest("hex")}`;
}

/** Reads a body up to the limit; null as soon as it is longer. */
export async function readMailBody(
	request: Pick<Request, "body" | "headers">,
	limit: number = MAX_MAIL_BYTES
): Promise<Uint8Array | null> {
	if (Number(request.headers.get("content-length") ?? 0) > limit) {
		return null;
	}
	const reader = request.body?.getReader();
	if (!reader) {
		return new Uint8Array();
	}
	const chunks: Uint8Array[] = [];
	let size = 0;
	let part = await reader.read();
	while (!part.done) {
		size += part.value.byteLength;
		if (size > limit) {
			await reader.cancel();
			return null;
		}
		chunks.push(part.value);
		part = await reader.read();
	}
	return Buffer.concat(chunks);
}
