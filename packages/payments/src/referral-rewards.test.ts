import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import {
	at,
	FRIEND,
	failWhen,
	NOW,
	type PlanRow,
	payments,
	plans,
	planWrites,
	REFERRER,
	referral,
	resetReferrals,
	restoreReferrals,
	seedReferral,
} from "./referral-rewards.fixtures.ts";

let storeIsDown = false;
let failNextPlanWrite = false;
failWhen({
	planWrite: () => {
		const fails = failNextPlanWrite;
		failNextPlanWrite = false;
		return fails;
	},
	store: () => storeIsDown,
});

beforeEach(() => {
	resetReferrals();
	storeIsDown = false;
	failNextPlanWrite = false;
});

afterEach(() => {
	setSystemTime();
});

afterAll(restoreReferrals);

describe("the reward switch", () => {
	it("is off unless the setting is exactly true", () => {
		expect(payments.referralRewardsOn({})).toBe(false);
		for (const value of ["", "false", "1", "yes", "TRUE", "on"]) {
			expect(
				payments.referralRewardsOn({ REFERRAL_REWARDS_ENABLED: value })
			).toBe(false);
		}
		expect(
			payments.referralRewardsOn({ REFERRAL_REWARDS_ENABLED: "true" })
		).toBe(true);
	});

	it("grants nothing and writes nothing while it is off", async () => {
		const id = seedReferral("qualified", at(-20));
		for (const value of [undefined, "false", "1"]) {
			if (value === undefined) {
				delete process.env.REFERRAL_REWARDS_ENABLED;
			} else {
				process.env.REFERRAL_REWARDS_ENABLED = value;
			}
			expect(await payments.grantReferralReward(id)).toEqual({
				ok: false,
				reason: "disabled",
			});
			expect(await payments.grantReferralReward(id, { byHand: true })).toEqual({
				ok: false,
				reason: "disabled",
			});
			expect(await payments.settleDueReferrals()).toEqual({
				enabled: false,
				due: 1,
				granted: 0,
				waiting: 1,
				rejected: 0,
				failed: 0,
			});
		}
		expect(referral()?.status).toBe("qualified");
		expect(referral()?.rewardedAt).toBeUndefined();
		expect(plans.size).toBe(0);
		expect(planWrites).toBe(0);
	});

	it("does not even read the referral store while it is off", async () => {
		delete process.env.REFERRAL_REWARDS_ENABLED;
		storeIsDown = true;
		expect(await payments.grantReferralReward("referral-a")).toEqual({
			ok: false,
			reason: "disabled",
		});
	});
});

describe("granting the free month", () => {
	it("gives a referrer on the free plan 30 days of Pro", async () => {
		const id = seedReferral("qualified", at(-20));
		expect(await payments.grantReferralReward(id)).toEqual({ ok: true });
		expect(plans.get(REFERRER)).toMatchObject({
			tier: "pro",
			status: "active",
			polarId: "referral:referral-a",
			expiresAt: at(30),
			currentPeriodEnd: at(30),
		});
		expect(referral()).toMatchObject({ status: "rewarded", rewardedAt: NOW });
		expect(plans.has(FRIEND)).toBe(false);
	});

	it("grants one referral once, also when two requests race", async () => {
		const id = seedReferral("qualified", at(-20));
		const grants = await Promise.all([
			payments.grantReferralReward(id),
			payments.grantReferralReward(id),
		]);
		expect(grants.filter((grant) => grant.ok)).toHaveLength(1);
		expect(await payments.grantReferralReward(id)).toEqual({
			ok: false,
			reason: "not_qualified",
		});
		expect(plans.get(REFERRER)?.expiresAt).toEqual(at(30));
		expect(planWrites).toBe(1);
	});

	it("adds the month to an earlier free month that still runs", async () => {
		plans.set(REFERRER, {
			_id: "plan-referrer",
			userId: REFERRER,
			tier: "pro",
			status: "active",
			polarId: "referral:earlier",
			currentPeriodEnd: at(10),
			expiresAt: at(10),
			updatedAt: new Date(0),
		});
		const id = seedReferral("qualified", at(-20));
		expect(await payments.grantReferralReward(id)).toEqual({ ok: true });
		expect(plans.get(REFERRER)).toMatchObject({
			tier: "pro",
			polarId: "referral:earlier",
			expiresAt: at(40),
			currentPeriodEnd: at(40),
		});
	});

	it("does not touch a plan that Polar bills, and waits for an admin", async () => {
		const billed: PlanRow = {
			_id: "plan-referrer",
			userId: REFERRER,
			tier: "pro",
			status: "active",
			polarId: "polar-subscription",
			currentPeriodEnd: at(12),
			expiresAt: null,
			updatedAt: new Date(0),
		};
		plans.set(REFERRER, { ...billed });
		const id = seedReferral("qualified", at(-20));
		expect(await payments.grantReferralReward(id)).toEqual({
			ok: false,
			reason: "needs_manual",
		});
		expect(plans.get(REFERRER)).toEqual(billed);
		expect(referral()?.status).toBe("qualified");

		// The admin added the month in Polar and marks the referral.
		expect(await payments.grantReferralReward(id, { byHand: true })).toEqual({
			ok: true,
		});
		expect(plans.get(REFERRER)).toEqual(billed);
		expect(referral()?.status).toBe("rewarded");
		expect(planWrites).toBe(0);
	});

	it("waits for an admin while the member's own payment is late", async () => {
		// Polar tries the card again. Its next event would overwrite the month.
		const late: PlanRow = {
			_id: "plan-referrer",
			userId: REFERRER,
			tier: "pro",
			status: "past_due",
			polarId: "polar-subscription",
			currentPeriodEnd: at(-1),
			expiresAt: null,
			updatedAt: new Date(0),
		};
		plans.set(REFERRER, { ...late });
		const id = seedReferral("qualified", at(-20));
		expect(await payments.grantReferralReward(id)).toEqual({
			ok: false,
			reason: "needs_manual",
		});
		expect(plans.get(REFERRER)).toEqual(late);
		expect(referral()?.status).toBe("qualified");
	});

	it("does not touch a Lifetime plan", async () => {
		plans.set(REFERRER, {
			_id: "plan-referrer",
			userId: REFERRER,
			tier: "lifetime",
			status: "active",
			polarId: "lifetime-order",
			currentPeriodEnd: null,
			expiresAt: null,
			updatedAt: new Date(0),
		});
		const id = seedReferral("qualified", at(-20));
		expect(await payments.grantReferralReward(id)).toEqual({
			ok: false,
			reason: "needs_manual",
		});
		expect(plans.get(REFERRER)?.tier).toBe("lifetime");
		expect(planWrites).toBe(0);
	});

	it("grants nothing before the 14 days are over", async () => {
		const id = seedReferral("qualified", at(-13.9));
		expect(await payments.grantReferralReward(id)).toEqual({
			ok: false,
			reason: "not_due",
		});
		expect(await payments.settleDueReferrals()).toMatchObject({
			due: 0,
			granted: 0,
		});
		expect(plans.size).toBe(0);
		expect(referral()?.status).toBe("qualified");
	});

	it("grants nothing for pending, rejected or unknown referrals", async () => {
		expect(await payments.grantReferralReward("no-such-referral")).toEqual({
			ok: false,
			reason: "not_found",
		});
		const id = seedReferral("rejected", at(-20));
		expect(await payments.grantReferralReward(id)).toEqual({
			ok: false,
			reason: "not_qualified",
		});
		expect(await payments.grantReferralReward(id, { byHand: true })).toEqual({
			ok: false,
			reason: "not_qualified",
		});
		expect(plans.size).toBe(0);
	});

	it("puts the referral back when the plan could not be written", async () => {
		const id = seedReferral("qualified", at(-20));
		failNextPlanWrite = true;
		await expect(payments.grantReferralReward(id)).rejects.toThrow(
			"plan write failed"
		);
		expect(referral()?.status).toBe("qualified");
		expect(referral()?.rewardedAt).toBeUndefined();
		expect(plans.size).toBe(0);
		// The next run grants it.
		expect(await payments.settleDueReferrals()).toMatchObject({
			enabled: true,
			due: 1,
			granted: 1,
			failed: 0,
		});
		expect(plans.get(REFERRER)?.tier).toBe("pro");
	});
});
