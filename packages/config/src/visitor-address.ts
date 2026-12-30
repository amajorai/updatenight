/**
 * The visitor's address on a request the web server sends to the API for
 * that visitor. The API sees the web server connect, not the visitor, and
 * forwarded headers hold text the visitor can write. So the web server signs
 * the address it saw itself with a secret both servers hold, and the API
 * takes the address only with a good and fresh signature.
 *
 * The secret is VISITOR_ADDRESS_SECRET, the same value on both servers. On a
 * server without it nothing is signed and nothing is accepted.
 *
 * Node and Bun only, never in a browser bundle. The address and the secret
 * are never logged.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const VISITOR_ADDRESS_HEADER = "x-visitor-address";
export const VISITOR_ADDRESS_SECRET_ENV = "VISITOR_ADDRESS_SECRET";

const MIN_SECRET_LENGTH = 32;
const MAX_ADDRESS_LENGTH = 200;
const MS_PER_SECOND = 1000;
/** How far the clocks of the two servers and a slow request may be apart. */
const MAX_AGE_SECONDS = 300;
/** The letters of an IPv4 or IPv6 address, with its zone or port. */
const ADDRESS_RE = /^[\w.:%[\]-]{1,200}$/;
/** `<seconds>.<signature>.<address>` */
const SIGNED_RE = /^(\d{1,12})\.([0-9a-f]{64})\.([\w.:%[\]-]{1,200})$/;

interface HeaderReader {
	get(name: string): string | null;
}

/** The shared secret, or null while it is not set or too short to be one. */
function sharedSecret(): string | null {
	const secret = process.env[VISITOR_ADDRESS_SECRET_ENV]?.trim() ?? "";
	return secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

function signatureOf(secret: string, seconds: string, address: string) {
	return createHmac("sha256", secret)
		.update(`visitor-address:v1:${seconds}:${address}`)
		.digest();
}

/**
 * The address our own proxy saw, from the headers a caller cannot write
 * (packages/api/src/lib/client-address.ts explains the order), or null.
 */
export function proxyAddress(headers: HeaderReader): string | null {
	const address =
		headers.get("cf-connecting-ip")?.trim() ||
		headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
		headers.get("x-real-ip")?.trim();
	return address ? address.slice(0, MAX_ADDRESS_LENGTH) : null;
}

/** Whether this server holds the secret, so signatures count for it. */
export function visitorAddressSigning(): boolean {
	return sharedSecret() !== null;
}

/**
 * The value of VISITOR_ADDRESS_HEADER for a request the web server makes
 * for the visitor whose request carries `visitor`. Null without the secret
 * or when no proxy named an address: then the header is left out.
 */
export function signVisitorAddress(
	visitor: HeaderReader,
	now: number = Date.now()
): string | null {
	const secret = sharedSecret();
	const address = proxyAddress(visitor);
	if (!(secret && address && ADDRESS_RE.test(address))) {
		return null;
	}
	const seconds = String(Math.floor(now / MS_PER_SECOND));
	const signature = signatureOf(secret, seconds, address).toString("hex");
	return `${seconds}.${signature}.${address}`;
}

/**
 * The visitor's address the web server signed, or null for a request
 * without one, with a wrong or old signature, or on a server without the
 * secret. The text of a refused header is never used for anything.
 */
export function signedVisitorAddress(
	headers: HeaderReader,
	now: number = Date.now()
): string | null {
	const secret = sharedSecret();
	const match = secret
		? SIGNED_RE.exec(headers.get(VISITOR_ADDRESS_HEADER) ?? "")
		: null;
	if (!(secret && match)) {
		return null;
	}
	const [, seconds, signature, address] = match;
	const good = timingSafeEqual(
		Buffer.from(signature, "hex"),
		signatureOf(secret, seconds, address)
	);
	const age = Math.abs(now / MS_PER_SECOND - Number(seconds));
	return good && age <= MAX_AGE_SECONDS ? address : null;
}
