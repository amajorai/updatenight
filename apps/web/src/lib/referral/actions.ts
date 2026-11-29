"use server";

import {
	normalizeReferralCode,
	REFERRAL_COOKIE,
} from "@updatenight/types/referral";
import { cookies } from "next/headers";
import { claimReferral } from "./claim";
import { referralApi } from "./server";

// These actions take no arguments. Each one acts for the visitor who calls
// it, with that visitor's own cookies, so there is nothing a caller could
// point at somebody else.

/**
 * Passes the referral cookie of the signed-in visitor to the API and deletes
 * it (see claim.ts). Safe to call at any time: without a cookie or without a
 * session nothing happens.
 */
export async function claimReferralAction(): Promise<void> {
	const jar = await cookies();
	await claimReferral({
		read: () => jar.get(REFERRAL_COOKIE)?.value,
		remove: () => {
			jar.delete(REFERRAL_COOKIE);
		},
		post: async (ref) => {
			const answer = await referralApi("/api/referrals/claim", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ ref }),
			});
			return answer.status;
		},
	});
}

/** The signed-in visitor's own referral code, or null. */
export async function ownReferralCodeAction(): Promise<string | null> {
	const answer = await referralApi("/api/referrals/code");
	if (answer.status !== 200) {
		return null;
	}
	const code = (answer.body as { code?: unknown } | null)?.code;
	return normalizeReferralCode(code);
}

/** True while the discount for invited visitors is set up on the server. */
export async function referralOfferAction(): Promise<boolean> {
	const answer = await referralApi("/api/referrals/offer");
	return (
		answer.status === 200 &&
		(answer.body as { discount?: unknown } | null)?.discount === true
	);
}
