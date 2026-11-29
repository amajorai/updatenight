// Hands the `un_ref` cookie of a signed-in visitor to the API once.
//
// The sign-up request goes from the browser to the API host, which does not
// see a cookie of the web host. So after sign-in the web server reads its own
// HttpOnly cookie and passes the text on. The API decides everything: who the
// user is (the session), who referred them (a lookup of the code), first
// touch, self-referral and the age of the account. Nothing here names a user.

import { parseReferralCookie } from "@updatenight/types/referral";

export type ClaimOutcome = "claimed" | "invalid" | "kept" | "none";

export interface ClaimDeps {
	/** Sends the cookie text to `POST /api/referrals/claim`; gives the status. */
	post: (ref: string) => Promise<number>;
	/** The raw cookie text, or undefined when the browser sent none. */
	read: () => string | undefined;
	/** Deletes the cookie. */
	remove: () => void;
}

/**
 * - no cookie: nothing happens.
 * - a cookie that is not ours: deleted, never sent.
 * - the API took it (whatever it decided) or refused its shape: deleted, so
 *   it is sent once only.
 * - not signed in, limited, or the API failed: kept for a later visit.
 */
export async function claimReferral(deps: ClaimDeps): Promise<ClaimOutcome> {
	const text = deps.read();
	if (text === undefined) {
		return "none";
	}
	if (!parseReferralCookie(text)) {
		deps.remove();
		return "invalid";
	}
	let status: number;
	try {
		status = await deps.post(text);
	} catch {
		return "kept";
	}
	if ((status >= 200 && status < 300) || status === 400) {
		deps.remove();
		return "claimed";
	}
	return "kept";
}
