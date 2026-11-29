"use server";

import {
	REFERRAL_STATUSES,
	type ReferralStatus,
} from "@updatenight/types/referral";
import { apiErrorText, referralApi } from "@/src/lib/referral/server";

// Every action here calls the API as the visitor. The API checks the admin
// role on each request, so calling an action without it changes nothing.

export interface AdminReferralParty {
	email: string | null;
	id: string;
}

export interface AdminReferralRow {
	code: string;
	createdAt: string;
	id: string;
	orderId?: string;
	qualifiedAt?: string;
	referred: AdminReferralParty;
	referrer: AdminReferralParty;
	rejectedReason?: string;
	rewardDueAt?: string;
	rewardedAt?: string;
	/** Other listed referrals of the same referrer from the same address. */
	sameAddress: number;
	source: string;
	status: ReferralStatus;
}

export interface AdminReferralList {
	/** Qualified referrals whose 14-day wait is over. */
	due: number;
	items: AdminReferralRow[];
	/** False when the list could not be read. */
	loaded: boolean;
	/** REFERRAL_REWARDS_ENABLED on the server. */
	rewardsEnabled: boolean;
}

export interface AdminReferralResult {
	error?: string;
	ok: boolean;
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const NOT_LOADED: AdminReferralList = {
	due: 0,
	items: [],
	loaded: false,
	rewardsEnabled: false,
};

export async function fetchAdminReferralsAction(
	status?: string
): Promise<AdminReferralList> {
	// Only a known status is put into the address.
	const filter = REFERRAL_STATUSES.find((known) => known === status);
	const answer = await referralApi(
		`/api/admin/referrals${filter ? `?status=${filter}` : ""}`
	);
	if (answer.status !== 200 || !answer.body) {
		return NOT_LOADED;
	}
	const body = answer.body as Partial<AdminReferralList>;
	return {
		due: typeof body.due === "number" ? body.due : 0,
		items: Array.isArray(body.items) ? body.items : [],
		loaded: true,
		rewardsEnabled: body.rewardsEnabled === true,
	};
}

/**
 * Grants the free month of one qualified referral. `byHand` records a month
 * that the admin already added in Polar. While rewards are switched off the
 * API refuses both and its reason is passed back.
 */
export async function approveReferralAction(
	id: string,
	byHand = false
): Promise<AdminReferralResult> {
	if (typeof id !== "string" || !OBJECT_ID.test(id)) {
		return { ok: false, error: "Not found" };
	}
	const answer = await referralApi(`/api/admin/referrals/${id}/approve`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ byHand: byHand === true }),
	});
	if (answer.status === 200) {
		return { ok: true };
	}
	return {
		ok: false,
		error: apiErrorText(answer.body) ?? "The reward was not granted.",
	};
}

export async function rejectReferralAction(
	id: string
): Promise<AdminReferralResult> {
	if (typeof id !== "string" || !OBJECT_ID.test(id)) {
		return { ok: false, error: "Not found" };
	}
	const answer = await referralApi(`/api/admin/referrals/${id}/reject`, {
		method: "POST",
	});
	if (answer.status === 200) {
		return { ok: true };
	}
	return {
		ok: false,
		error: apiErrorText(answer.body) ?? "The referral was not rejected.",
	};
}
