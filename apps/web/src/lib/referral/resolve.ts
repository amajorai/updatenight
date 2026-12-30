import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
} from "@updatenight/config/visitor-address";
import { normalizeReferralCode } from "@updatenight/types/referral";

// A visit never waits longer than this for the answer.
const RESOLVE_TIMEOUT_MS = 1500;

/** The visitor address the web host was given, passed on for the rate limit. */
export function forwardedAddress(headers: Headers): string | null {
	const address = headers.get("x-forwarded-for") ?? headers.get("x-real-ip");
	return address ? address.slice(0, 200) : null;
}

/** The address as the API counts it: as it came, and signed (when set up). */
function addressHeaders(visitor: Headers): Record<string, string> {
	const headers: Record<string, string> = {};
	const address = forwardedAddress(visitor);
	if (address) {
		headers["x-forwarded-for"] = address;
	}
	const signed = signVisitorAddress(visitor);
	if (signed) {
		headers[VISITOR_ADDRESS_HEADER] = signed;
	}
	return headers;
}

/**
 * Asks the API whether a referral code exists. The API answers yes or no and
 * limits lookups per address. Anything but a clear yes (a malformed code, a
 * limit, an error, no answer in time) counts as no.
 */
export async function resolveReferralCode(
	value: string,
	headers: Headers,
	fetcher: typeof fetch = fetch
): Promise<boolean> {
	// Only a value with the exact shape of a code is put into the address.
	const code = normalizeReferralCode(value);
	const server = process.env.NEXT_PUBLIC_SERVER_URL;
	if (!(code && server)) {
		return false;
	}
	try {
		const response = await fetcher(`${server}/api/referrals/resolve/${code}`, {
			cache: "no-store",
			headers: addressHeaders(headers),
			signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
		});
		if (!response.ok) {
			return false;
		}
		const body = (await response.json()) as { valid?: unknown };
		return body.valid === true;
	} catch {
		return false;
	}
}
