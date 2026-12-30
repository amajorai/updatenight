// The parts of the referral program that touch money: the discount a
// referred user gets at checkout, the paid and refunded orders that move a
// referral on, and the free month of the referrer.
//
// The free month is the only code here that changes a subscription. It runs
// behind REFERRAL_REWARDS_ENABLED, which is off unless the setting is exactly
// "true". While it is off nothing is granted, whoever asks: not the cron job
// and not an admin.
//
// No function here calls Polar. The free month is a plan row of this site
// with an end date, like the Project Pack. A referrer whose plan is billed
// by Polar (or who holds Lifetime) cannot be extended that way; such a
// reward waits for an admin, who adds the month in Polar by hand.

import {
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config";
import {
	REFERRAL_DISCOUNT_SETTING,
	REFERRAL_REWARD_DAYS,
	REFERRAL_REWARDS_SWITCH,
	referralRewardsEnabled,
} from "@updatenight/types";

const DAY_MS = 86_400_000;
const WRITE_ATTEMPTS = 3;
const DUPLICATE_KEY = 11_000;
const SETTLE_BATCH = 100;

type EnvSource = Record<string, string | undefined>;

/** True while rewards may be granted. Off by default. */
export function referralRewardsOn(source: EnvSource = process.env): boolean {
	return referralRewardsEnabled(source[REFERRAL_REWARDS_SWITCH]);
}

/**
 * True when the discount of referred users is set up, so the site may tell a
 * visitor about it. Says nothing about which discount it is.
 */
export function referralDiscountReady(
	source: EnvSource = process.env
): boolean {
	return Boolean(source[REFERRAL_DISCOUNT_SETTING]?.trim());
}

/**
 * The discount for the checkout of a referred user, or null. It is given for
 * the first month of Pro only: the monthly Pro plan, a user who was referred
 * by a code, has not paid yet and never had a plan. The id comes from the
 * server's settings; the buyer sends nothing. A lookup that fails gives no
 * discount and never blocks the sale.
 */
export async function referralDiscountFor(
	userId: string,
	tier: string,
	period: string,
	source: EnvSource = process.env
): Promise<string | null> {
	const discountId = source[REFERRAL_DISCOUNT_SETTING]?.trim();
	if (!(discountId && userId && tier === "pro" && period === "monthly")) {
		return null;
	}
	try {
		const { isReferredAndUnpaid, mongoReferralStore, Subscription } =
			await import("@updatenight/db");
		if (!(await isReferredAndUnpaid(mongoReferralStore(), userId))) {
			return null;
		}
		// A plan row means the first month is over, also when it cost nothing.
		const plan = await Subscription.findOne({ userId }).lean();
		return plan ? null : discountId;
	} catch {
		return null;
	}
}

export interface ReferralOrderEvent {
	/** What the buyer paid, in the smallest currency unit. */
	amount?: number;
	orderId?: string;
	paidAt?: string;
	timestamp?: string;
	type: string;
	/** The buyer as the payment provider vouches for it. */
	userId?: string;
}

/**
 * Moves a referral on for a paid or refunded plan order. Callers pass events
 * whose signature was verified; there is no other way in.
 */
export async function noteReferralOrder(
	event: ReferralOrderEvent,
	now: Date = new Date()
): Promise<void> {
	if (!event.orderId) {
		return;
	}
	const {
		mongoReferralStore,
		recordReferredOrderPaid,
		recordReferredOrderRefunded,
	} = await import("@updatenight/db");
	if (event.type === "order.refunded") {
		await recordReferredOrderRefunded(mongoReferralStore(), event.orderId);
		return;
	}
	if (event.type !== "order.paid" || !event.userId) {
		return;
	}
	const paidTime = Date.parse(event.paidAt ?? event.timestamp ?? "");
	await recordReferredOrderPaid(mongoReferralStore(), {
		userId: event.userId,
		orderId: event.orderId,
		amount: typeof event.amount === "number" ? event.amount : 0,
		paidAt: Number.isFinite(paidTime) ? new Date(paidTime) : now,
		now,
	});
}

type StoredPlan = SubscriptionAccess & {
	_id?: unknown;
	polarId?: string;
	updatedAt?: Date;
};

type PlanChange = Record<string, unknown>;

function endTimeOf(value: Date | string | null | undefined): number | null {
	if (value == null) {
		return null;
	}
	const time = value instanceof Date ? value.getTime() : Date.parse(value);
	return Number.isFinite(time) ? time : null;
}

// The change that gives one free month, or null when the plan cannot take
// one here: it is billed by Polar or it is Lifetime. A plan whose last payment
// failed is still billed: Polar tries again, and its next event would
// overwrite a month that was written here.
function freeMonthChange(
	stored: StoredPlan | null,
	referralId: string,
	now: Date
): PlanChange | null {
	const month = REFERRAL_REWARD_DAYS * DAY_MS;
	if (stored?.status === "past_due") {
		return null;
	}
	const tier = tierOfSubscription(stored, now.getTime());
	if (tier === "free") {
		const end = new Date(now.getTime() + month);
		return {
			tier: "pro",
			status: "active",
			polarId: `referral:${referralId}`,
			currentPeriodEnd: end,
			expiresAt: end,
		};
	}
	// A running Pro plan with an end date of its own (an earlier free month or
	// a Project Pack) gets the month added to that date.
	const expires = endTimeOf(stored?.expiresAt);
	if (tier === "pro" && expires !== null) {
		const end = new Date(expires + month);
		return { currentPeriodEnd: end, expiresAt: end };
	}
	return null;
}

async function readPlan(userId: string): Promise<StoredPlan | null> {
	const { Subscription } = await import("@updatenight/db");
	return await Subscription.findOne({ userId }).lean<StoredPlan | null>();
}

// Writes the change only when the plan row is still the one that was read.
// False means it changed in between (a payment event, or another reward).
async function writePlan(
	userId: string,
	stored: StoredPlan | null,
	change: PlanChange
): Promise<boolean> {
	const { Subscription } = await import("@updatenight/db");
	if (stored) {
		const written = await Subscription.findOneAndUpdate(
			{ _id: stored._id, userId, updatedAt: stored.updatedAt },
			{ $set: change }
		);
		return written !== null;
	}
	try {
		await Subscription.create({ userId, ...change });
		return true;
	} catch (error) {
		if ((error as { code?: number } | null)?.code === DUPLICATE_KEY) {
			return false;
		}
		throw error;
	}
}

async function addFreeMonth(
	userId: string,
	referralId: string,
	now: Date
): Promise<"granted" | "needs_manual"> {
	for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
		const stored = await readPlan(userId);
		const change = freeMonthChange(stored, referralId, now);
		if (!change) {
			return "needs_manual";
		}
		if (await writePlan(userId, stored, change)) {
			return "granted";
		}
	}
	throw new Error("The plan changed while the free month was added");
}

export type GrantRefusal =
	| "disabled"
	| "needs_manual"
	| "not_due"
	| "not_found"
	| "not_qualified"
	| "yearly_cap";

export type GrantResult = { ok: false; reason: GrantRefusal } | { ok: true };

export interface GrantOptions {
	/**
	 * An admin added the month in Polar by hand: mark the referral rewarded
	 * and change no plan here.
	 */
	byHand?: boolean;
	now?: Date;
}

/**
 * Grants the referrer's free month for one referral. The switch is read
 * first: while it is off this returns before anything is read or written.
 * The referral is claimed in one step that a second caller cannot win, then
 * the month is added; if that fails the claim is put back.
 */
export async function grantReferralReward(
	referralId: string,
	options: GrantOptions = {},
	source: EnvSource = process.env
): Promise<GrantResult> {
	if (!referralRewardsOn(source)) {
		return { ok: false, reason: "disabled" };
	}
	const now = options.now ?? new Date();
	const { claimReferralReward, mongoReferralStore, releaseReferralReward } =
		await import("@updatenight/db");
	const store = mongoReferralStore();
	if (!options.byHand) {
		const referral = await store.findReferralById(referralId);
		if (!referral) {
			return { ok: false, reason: "not_found" };
		}
		const plan = await readPlan(referral.referrerUserId);
		if (!freeMonthChange(plan, referral.id, now)) {
			return { ok: false, reason: "needs_manual" };
		}
	}
	const claim = await claimReferralReward(store, referralId, now);
	if (!claim.ok) {
		return claim;
	}
	if (options.byHand) {
		return { ok: true };
	}
	try {
		const added = await addFreeMonth(
			claim.referral.referrerUserId,
			claim.referral.id,
			now
		);
		if (added === "needs_manual") {
			await releaseReferralReward(store, referralId);
			return { ok: false, reason: "needs_manual" };
		}
	} catch (error) {
		await releaseReferralReward(store, referralId);
		throw error;
	}
	return { ok: true };
}

export interface SettleResult {
	/** Referrals whose 14 day wait is over. */
	due: number;
	enabled: boolean;
	failed: number;
	granted: number;
	rejected: number;
	/** Due and not granted: the switch is off or an admin has to act. */
	waiting: number;
}

/**
 * Grants every reward that is due. With the switch off it only counts them.
 */
export async function settleDueReferrals(
	options: { limit?: number; now?: Date } = {},
	source: EnvSource = process.env
): Promise<SettleResult> {
	const now = options.now ?? new Date();
	const { listDueReferrals, mongoReferralStore } = await import(
		"@updatenight/db"
	);
	const due = await listDueReferrals(
		mongoReferralStore(),
		now,
		options.limit ?? SETTLE_BATCH
	);
	const result: SettleResult = {
		enabled: referralRewardsOn(source),
		due: due.length,
		granted: 0,
		waiting: 0,
		rejected: 0,
		failed: 0,
	};
	if (!result.enabled) {
		result.waiting = due.length;
		return result;
	}
	for (const referral of due) {
		try {
			const grant = await grantReferralReward(referral.id, { now }, source);
			if (grant.ok) {
				result.granted += 1;
			} else if (grant.reason === "yearly_cap") {
				result.rejected += 1;
			} else {
				result.waiting += 1;
			}
		} catch {
			result.failed += 1;
		}
	}
	return result;
}
