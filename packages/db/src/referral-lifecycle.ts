// The states a referral moves through after sign-up: the first paid order, a
// refund, the reward and a rejection by an admin.

import {
	REFERRAL_REFUND_WINDOW_DAYS,
	REFERRAL_YEARLY_REWARD_CAP,
	type ReferralRejectedReason,
	referralRewardDueAt,
} from "@updatenight/types";
import type {
	CapWindow,
	ReferralRecord,
	ReferralStore,
} from "./referral-store.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 365 * DAY_MS;

/**
 * True while a user was referred by a code and has not paid yet: the state
 * in which the first month of Pro is discounted at checkout.
 */
export async function isReferredAndUnpaid(
	store: ReferralStore,
	userId: string
): Promise<boolean> {
	const referral = await store.findReferralByReferred(userId);
	return referral?.status === "pending" && !referral.orderId;
}

// The cap counts a referral in the 365 days that end with its own payment,
// so it does not depend on when a reward is granted.
function capWindowOf(id: string, qualifiedAt: Date): CapWindow {
	return {
		after: new Date(qualifiedAt.getTime() - YEAR_MS),
		upTo: qualifiedAt,
		excludeId: id,
	};
}

export type PaidOrderResult =
	| { outcome: "ignored" }
	| { outcome: "qualified"; referral: ReferralRecord }
	| { outcome: "rejected"; reason: ReferralRejectedReason };

export interface PaidOrderInput {
	/** What was paid, in the smallest currency unit. */
	amount: number;
	now: Date;
	orderId: string;
	paidAt: Date;
	/** The buyer, from the verified payment event. */
	userId: string;
}

/**
 * Notes the first paid order of a referred user. Callers pass verified
 * payment events only. An order that moved no money (a fully discounted first
 * month) does not qualify; the first order that is really paid does.
 */
export async function recordReferredOrderPaid(
	store: ReferralStore,
	input: PaidOrderInput
): Promise<PaidOrderResult> {
	if (!(input.userId && input.orderId && input.amount > 0)) {
		return { outcome: "ignored" };
	}
	if (!Number.isFinite(input.paidAt.getTime())) {
		return { outcome: "ignored" };
	}
	const referral = await store.findReferralByReferred(input.userId);
	if (referral?.status !== "pending") {
		return { outcome: "ignored" };
	}
	// A payment date in the future would only shorten nothing: it is cut to now.
	const qualifiedAt = new Date(
		Math.min(input.paidAt.getTime(), input.now.getTime())
	);
	const used = await store.countCapUse(
		referral.referrerUserId,
		capWindowOf(referral.id, qualifiedAt)
	);
	if (used >= REFERRAL_YEARLY_REWARD_CAP) {
		const rejected = await store.transition(referral.id, ["pending"], {
			status: "rejected",
			rejectedReason: "yearly_cap",
			orderId: input.orderId,
		});
		return rejected
			? { outcome: "rejected", reason: "yearly_cap" }
			: { outcome: "ignored" };
	}
	const qualified = await store.transition(referral.id, ["pending"], {
		status: "qualified",
		orderId: input.orderId,
		qualifiedAt,
	});
	return qualified
		? { outcome: "qualified", referral: qualified }
		: { outcome: "ignored" };
}

export type RefundResult =
	| { outcome: "after_reward" }
	| { outcome: "ignored" }
	| { outcome: "rejected" };

/**
 * A refund of the order that qualified a referral. Until the reward is
 * granted the referral is rejected. A reward that was already granted stays.
 */
export async function recordReferredOrderRefunded(
	store: ReferralStore,
	orderId: string
): Promise<RefundResult> {
	if (!orderId) {
		return { outcome: "ignored" };
	}
	const referral = await store.findReferralByOrder(orderId);
	if (!referral) {
		return { outcome: "ignored" };
	}
	if (referral.status === "rewarded") {
		return { outcome: "after_reward" };
	}
	const rejected = await store.transition(referral.id, ["qualified"], {
		status: "rejected",
		rejectedReason: "refunded",
	});
	return rejected ? { outcome: "rejected" } : { outcome: "ignored" };
}

export type RewardClaimRefusal =
	| "not_due"
	| "not_found"
	| "not_qualified"
	| "yearly_cap";

export type RewardClaim =
	| { ok: false; reason: RewardClaimRefusal }
	| { ok: true; referral: ReferralRecord };

/**
 * Takes the reward of a qualified referral: checks the 14 day wait and the
 * yearly cap, then marks it rewarded in one step that only one caller can
 * win. The caller applies the free month afterwards and calls
 * `releaseReferralReward` if that fails. Nothing here touches billing.
 */
export async function claimReferralReward(
	store: ReferralStore,
	id: string,
	now: Date
): Promise<RewardClaim> {
	const referral = await store.findReferralById(id);
	if (!referral) {
		return { ok: false, reason: "not_found" };
	}
	if (!(referral.status === "qualified" && referral.qualifiedAt)) {
		return { ok: false, reason: "not_qualified" };
	}
	if (referralRewardDueAt(referral.qualifiedAt).getTime() > now.getTime()) {
		return { ok: false, reason: "not_due" };
	}
	const used = await store.countCapUse(
		referral.referrerUserId,
		capWindowOf(referral.id, referral.qualifiedAt)
	);
	if (used >= REFERRAL_YEARLY_REWARD_CAP) {
		await store.transition(referral.id, ["qualified"], {
			status: "rejected",
			rejectedReason: "yearly_cap",
		});
		return { ok: false, reason: "yearly_cap" };
	}
	const claimed = await store.transition(referral.id, ["qualified"], {
		status: "rewarded",
		rewardedAt: now,
	});
	return claimed
		? { ok: true, referral: claimed }
		: { ok: false, reason: "not_qualified" };
}

/** Puts a claimed reward back when the free month could not be applied. */
export async function releaseReferralReward(
	store: ReferralStore,
	id: string
): Promise<void> {
	await store.transition(id, ["rewarded"], {
		status: "qualified",
		rewardedAt: null,
	});
}

/** An admin rejects a referral that has not been rewarded. */
export async function rejectReferral(
	store: ReferralStore,
	id: string
): Promise<ReferralRecord | null> {
	return await store.transition(id, ["pending", "qualified"], {
		status: "rejected",
		rejectedReason: "admin",
	});
}

/** Qualified referrals whose 14 day wait is over. */
export async function listDueReferrals(
	store: ReferralStore,
	now: Date,
	limit = 100
): Promise<ReferralRecord[]> {
	return await store.listReferrals(
		{
			status: "qualified",
			qualifiedBefore: new Date(
				now.getTime() - REFERRAL_REFUND_WINDOW_DAYS * DAY_MS
			),
		},
		limit
	);
}
