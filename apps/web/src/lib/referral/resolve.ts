import { normalizeReferralCode } from "@updatenight/types/referral";

// A visit never waits longer than this for the answer.
const RESOLVE_TIMEOUT_MS = 1500;

/** The visitor address the web host was given, passed on for the rate limit. */
export function forwardedAddress(headers: Headers): string | null {
	const address = headers.get("x-forwarded-for") ?? headers.get("x-real-ip");
	return address ? address.slice(0, 200) : null;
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
	const address = forwardedAddress(headers);
	try {
		const response = await fetcher(`${server}/api/referrals/resolve/${code}`, {
			cache: "no-store",
			headers: address ? { "x-forwarded-for": address } : {},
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
