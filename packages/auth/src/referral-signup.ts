// First-touch referral attribution at sign-up.
//
// The `un_ref` cookie is the only input and it is untrusted: it names a
// referral code (or a badge), never a user. The referrer is looked up from the
// code on the server, and every rule (first touch, no self-referral) is
// applied there. The new user is the one the auth layer just created.

import { signedVisitorAddress } from "@updatenight/config/visitor-address";
import { REFERRAL_COOKIE } from "@updatenight/types";

// A Cookie header longer than this is not searched.
const MAX_COOKIE_HEADER = 8192;

/** The headers of the request that created a user, when there was one. */
export function requestHeadersOf(context: unknown): Headers | null {
	const candidate = context as {
		headers?: unknown;
		request?: { headers?: unknown } | null;
	} | null;
	if (candidate?.headers instanceof Headers) {
		return candidate.headers;
	}
	const fromRequest = candidate?.request?.headers;
	return fromRequest instanceof Headers ? fromRequest : null;
}

/** The raw text of one cookie, or null. The value is validated by its reader. */
export function readCookie(
	headers: Headers | null,
	name: string
): string | null {
	const header = headers?.get("cookie");
	if (!header || header.length > MAX_COOKIE_HEADER) {
		return null;
	}
	for (const part of header.split(";")) {
		const separator = part.indexOf("=");
		if (separator > 0 && part.slice(0, separator).trim() === name) {
			return part.slice(separator + 1).trim();
		}
	}
	return null;
}

/**
 * Records who referred a user that was just created. Does nothing, and
 * touches no database, when the sign-up request carries no referral cookie.
 */
export async function recordSignupReferral(
	userId: string,
	headers: Headers | null,
	now: Date = new Date()
): Promise<void> {
	const ref = readCookie(headers, REFERRAL_COOKIE);
	if (!(ref && headers)) {
		return;
	}
	const { attributeSignup, mongoReferralStore, requestAddress } = await import(
		"@updatenight/db"
	);
	await attributeSignup(mongoReferralStore(), {
		userId,
		ref,
		now,
		hashSecret: process.env.BETTER_AUTH_SECRET,
		signal: {
			// A sign-up on the site carries the address the web server signed.
			// It is compared with the referrer's device; no limit counts by it.
			ip: signedVisitorAddress(headers) ?? requestAddress(headers),
			userAgent: headers.get("user-agent"),
		},
	});
}
