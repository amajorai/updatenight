// The `un_ref` cookie on the web host: when it is written and with which
// attributes. The cookie text itself is made and read only by
// `@updatenight/types/referral`.
//
// First touch: a cookie that already names a referral code is never replaced.
// A badge is only a traffic source, so a referral code may take its place,
// but a second badge may not.

import {
	encodeReferralCookie,
	parseReferralCookie,
	REFERRAL_COOKIE_MAX_AGE_SECONDS,
	type ReferralRef,
} from "@updatenight/types/referral";

/**
 * The cookie text to write for a visit, or null when nothing is written:
 * there is no valid ref, or the browser already holds one that stays.
 */
export function nextReferralCookie(
	existing: string | undefined,
	incoming: ReferralRef | null
): string | null {
	if (!incoming) {
		return null;
	}
	const held = parseReferralCookie(existing);
	if (held?.kind === "code") {
		return null;
	}
	if (held?.kind === "badge" && incoming.kind === "badge") {
		return null;
	}
	return encodeReferralCookie(incoming);
}

/**
 * As `nextReferralCookie`, and a referral code must also exist. The lookup
 * runs only when a cookie would be written, so a visitor who already holds a
 * code costs no lookup. A failed lookup writes nothing.
 */
export async function referralCookieToSet(input: {
	codeExists: (code: string) => Promise<boolean>;
	existing: string | undefined;
	incoming: ReferralRef | null;
}): Promise<string | null> {
	const value = nextReferralCookie(input.existing, input.incoming);
	if (!(value && input.incoming)) {
		return null;
	}
	if (input.incoming.kind === "code") {
		const exists = await input
			.codeExists(input.incoming.code)
			.catch(() => false);
		if (!exists) {
			return null;
		}
	}
	return value;
}

/**
 * 60 days, not readable by scripts, sent on top-level navigation from other
 * sites (a friend's link) but not on their background requests, and only
 * over HTTPS in production. Host-only: no Domain attribute.
 */
export function referralCookieOptions(
	production: boolean = process.env.NODE_ENV === "production"
) {
	return {
		httpOnly: true,
		maxAge: REFERRAL_COOKIE_MAX_AGE_SECONDS,
		path: "/",
		sameSite: "lax" as const,
		secure: production,
	};
}
