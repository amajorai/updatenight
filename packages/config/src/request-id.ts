/**
 * Request ids: one per API request, sent back in the X-Request-Id header,
 * written on every log line of that request, and shown on error screens as
 * "Error ID" so a person can quote it. The web app makes its own ids in the
 * same form for errors that happen in the browser.
 *
 * Works in the browser, in Bun and in Node (Web Crypto only).
 */

/** The header that carries a request id, both ways. */
export const REQUEST_ID_HEADER = "x-request-id";

/** Crockford base32 in lower case: no i, l, o or u, so an id reads back well. */
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const ID_LENGTH = 12;

/**
 * An id we accept from a caller (a proxy, the web app): letters, digits and
 * `_ . : -`, 6 to 64 long. Anything else is replaced by a new id, so a
 * header can never put a line break or markup into a log line.
 */
const ACCEPTED_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{5,63}$/;

/** A new random id, 12 characters, such as "7kq2m9xd4tpa". */
export function newRequestId(): string {
	const bytes = new Uint8Array(ID_LENGTH);
	crypto.getRandomValues(bytes);
	let id = "";
	for (const byte of bytes) {
		id += ALPHABET[byte % ALPHABET.length];
	}
	return id;
}

/** True when `value` is an id we keep as it is. */
export function isRequestId(value: unknown): value is string {
	return typeof value === "string" && ACCEPTED_ID.test(value);
}

/** The id a caller sent when it is well formed, else a new one. */
export function requestIdOrNew(value: string | null | undefined): string {
	return isRequestId(value) ? value : newRequestId();
}
