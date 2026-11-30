import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";

const ENV_KEYS = [
	"BETTER_AUTH_SECRET",
	"BETTER_AUTH_URL",
	"DATABASE_URL",
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_FAST_TRACK",
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO",
	"POLAR_PRODUCT_PRO_MONTHLY",
	"POLAR_SUCCESS_URL",
	"POLAR_WEBHOOK_SECRET",
	"REFERRAL_DISCOUNT_ID",
	"REFERRAL_REWARDS_ENABLED",
	"SKIP_ENV_VALIDATION",
] as const;
const originalEnv = new Map<string, string | undefined>(
	ENV_KEYS.map((key) => [key, process.env[key]])
);

process.env.BETTER_AUTH_SECRET ??=
	"referral-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
// Never opened: every database call in this file goes to the stand-ins below.
process.env.DATABASE_URL ??=
	"mongodb://127.0.0.1:27018/updatenight-referral-tests";
process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
process.env.POLAR_PRODUCT_FAST_TRACK = "fast-track-product";
process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
process.env.POLAR_SUCCESS_URL = "http://localhost:3001/success";
process.env.SKIP_ENV_VALIDATION = "1";

const REFERRER = "64f0c0ffee0ddba11c0ffee1";
const FRIEND = "64f0c0ffee0ddba11c0ffee2";
const STRANGER = "64f0c0ffee0ddba11c0ffee3";
const CODE = "abcd2345";
// Outside the Black Friday and Cyber Monday windows, so no seasonal discount
// takes part in these checkouts.
const NOW = new Date("2026-08-10T08:00:00.000Z");
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW.getTime() + days * DAY);

// --- stand-in for the subscription table -----------------------------------

interface PlanRow {
	_id: string;
	currentPeriodEnd?: Date | null;
	expiresAt?: Date | null;
	polarId?: string;
	status: string;
	tier: string;
	updatedAt: Date;
	userId: string;
}

const plans = new Map<string, PlanRow>();
let planWrites = 0;
let failNextPlanWrite = false;

function matches(row: PlanRow, filter: Record<string, unknown>): boolean {
	if (filter._id !== undefined && filter._id !== row._id) {
		return false;
	}
	const updatedAt = filter.updatedAt;
	return !(
		updatedAt instanceof Date && updatedAt.getTime() !== row.updatedAt.getTime()
	);
}

function writePlanRow(userId: string, fields: Record<string, unknown>): void {
	if (failNextPlanWrite) {
		failNextPlanWrite = false;
		throw new Error("plan write failed");
	}
	planWrites += 1;
	const before = plans.get(userId);
	plans.set(userId, {
		_id: before?._id ?? `plan-${userId}`,
		tier: "free",
		status: "active",
		...before,
		...fields,
		userId,
		updatedAt: new Date(planWrites),
	} as PlanRow);
}

const Subscription = {
	findOne: (filter: { userId: string }) => ({
		lean: () => {
			const row = plans.get(filter.userId);
			return Promise.resolve(row ? { ...row } : null);
		},
	}),
	findOneAndUpdate: (
		filter: Record<string, unknown> & { userId: string },
		update: Record<string, unknown>,
		options?: { upsert?: boolean }
	) => {
		const before = plans.get(filter.userId);
		if (before ? !matches(before, filter) : !options?.upsert) {
			return Promise.resolve(null);
		}
		const fields = (update.$set ?? update) as Record<string, unknown>;
		const snapshot = before ? { ...before } : null;
		try {
			writePlanRow(filter.userId, fields);
		} catch (error) {
			return Promise.reject(error);
		}
		return Promise.resolve(snapshot);
	},
	create: (document: Record<string, unknown> & { userId: string }) => {
		if (plans.has(document.userId)) {
			return Promise.reject(
				Object.assign(new Error("duplicate"), { code: 11_000 })
			);
		}
		try {
			writePlanRow(document.userId, document);
		} catch (error) {
			return Promise.reject(error);
		}
		return Promise.resolve(document);
	},
};

// --- stand-ins for Polar and the referral store ----------------------------

const checkoutCreate = mock((_input: Record<string, unknown>) =>
	Promise.resolve({ url: "https://checkout.example.test/session" })
);
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = {
		list: () => Promise.resolve([{ result: { items: [] } }]),
		create: () => Promise.resolve({ id: "unused" }),
		update: () => Promise.resolve({ id: "unused" }),
	};
}

const referralRules = await import("@updatenight/db/referrals");
const { memoryReferralStore } = await import(
	"@updatenight/db/referral-memory-store"
);
let store = memoryReferralStore();
let storeIsDown = false;

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	...referralRules,
	mongoReferralStore: () => {
		if (storeIsDown) {
			throw new Error("database is down");
		}
		return store;
	},
	Subscription,
	// No order in this file belongs to a sponsorship.
	Sponsorship: {
		findOne: () => ({ lean: () => Promise.resolve(null) }),
	},
}));

const payments = await import("./index.ts");
const { noteReferralOrder, referralDiscountFor } = await import(
	"./referral-rewards.ts"
);

function seedReferral(
	status: "pending" | "qualified" | "rejected",
	qualifiedAt?: Date
): string {
	store.referrals.push({
		id: "referral-a",
		referrerUserId: REFERRER,
		referredUserId: FRIEND,
		code: CODE,
		source: "invite",
		status,
		orderId: qualifiedAt ? "order-1" : undefined,
		qualifiedAt,
		createdAt: at(-40),
	});
	return "referral-a";
}

const referral = () => store.referrals[0];

beforeEach(() => {
	setSystemTime(NOW);
	store = memoryReferralStore([
		{ id: REFERRER, email: "ada@example.com", createdAt: at(-200) },
		{ id: FRIEND, email: "maya@example.com", createdAt: at(-40) },
		{ id: STRANGER, email: "noor@example.com", createdAt: at(-40) },
	]);
	store.codes.push({ userId: REFERRER, code: CODE });
	storeIsDown = false;
	plans.clear();
	planWrites = 0;
	failNextPlanWrite = false;
	checkoutCreate.mockClear();
	process.env.REFERRAL_REWARDS_ENABLED = "true";
	process.env.REFERRAL_DISCOUNT_ID = "discount-referral";
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
	for (const [key, value] of originalEnv) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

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

type PolarEvent = Parameters<typeof payments.applyVerifiedPolarEvent>[0];

const paidOrder = (data: PolarEvent["data"] = {}): PolarEvent => ({
	type: "order.paid",
	timestamp: NOW.toISOString(),
	data: {
		id: "order-1",
		status: "paid",
		product_id: "pro-monthly-product",
		customer: { external_id: FRIEND },
		paid_at: NOW.toISOString(),
		total_amount: 900,
		...data,
	},
});

describe("verified payment events", () => {
	it("qualifies the referral on the first paid plan order", async () => {
		seedReferral("pending");
		await payments.applyVerifiedPolarEvent(paidOrder());
		expect(referral()).toMatchObject({
			status: "qualified",
			orderId: "order-1",
			qualifiedAt: NOW,
		});
		// The payment alone grants nothing.
		expect(plans.has(REFERRER)).toBe(false);
	});

	it("takes the buyer from the provider's customer, not from metadata", async () => {
		seedReferral("pending");
		await payments.applyVerifiedPolarEvent(
			paidOrder({ customer: undefined, metadata: { userId: FRIEND } })
		);
		expect(referral()?.status).toBe("pending");
		await payments.applyVerifiedPolarEvent(
			paidOrder({ customer: { external_id: STRANGER } })
		);
		expect(referral()?.status).toBe("pending");
	});

	it("ignores an order that is not paid or cost nothing", async () => {
		seedReferral("pending");
		await payments.applyVerifiedPolarEvent(paidOrder({ status: "pending" }));
		await payments.applyVerifiedPolarEvent(paidOrder({ status: "refunded" }));
		await payments.applyVerifiedPolarEvent(paidOrder({ total_amount: 0 }));
		await payments.applyVerifiedPolarEvent(
			paidOrder({ total_amount: undefined })
		);
		await payments.applyVerifiedPolarEvent({
			...paidOrder(),
			type: "order.created",
		});
		expect(referral()?.status).toBe("pending");
		expect(referral()?.orderId).toBeUndefined();
	});

	it("ignores orders that are not a plan", async () => {
		seedReferral("pending");
		await payments.applyVerifiedPolarEvent(
			paidOrder({ product_id: "some-other-product" })
		);
		await payments.applyVerifiedPolarEvent(
			paidOrder({
				product_id: "fast-track-product",
				metadata: { type: "fast-track", userId: FRIEND },
			})
		);
		await payments.applyVerifiedPolarEvent(
			paidOrder({ metadata: { type: "sponsorship" } })
		);
		expect(referral()?.status).toBe("pending");
	});

	it("rejects the referral when the order is refunded", async () => {
		seedReferral("pending");
		await payments.applyVerifiedPolarEvent(paidOrder());
		await payments.applyVerifiedPolarEvent({
			type: "order.refunded",
			timestamp: at(3).toISOString(),
			data: {
				id: "order-1",
				status: "refunded",
				product_id: "pro-monthly-product",
				customer: { external_id: FRIEND },
			},
		});
		expect(referral()).toMatchObject({
			status: "rejected",
			rejectedReason: "refunded",
		});
		setSystemTime(at(30));
		expect(await payments.settleDueReferrals()).toMatchObject({
			due: 0,
			granted: 0,
		});
		expect(plans.size).toBe(0);
	});

	it("leaves other referrals alone when another order is refunded", async () => {
		seedReferral("pending");
		await payments.applyVerifiedPolarEvent(paidOrder());
		await payments.applyVerifiedPolarEvent({
			type: "order.refunded",
			data: { id: "order-2", status: "refunded" },
		});
		expect(referral()?.status).toBe("qualified");
	});

	it("never fails billing when the referral step fails", async () => {
		storeIsDown = true;
		await payments.applyVerifiedPolarEvent(
			paidOrder({ product_id: "lifetime-product", total_amount: 19_900 })
		);
		expect(plans.get(FRIEND)).toMatchObject({
			tier: "lifetime",
			status: "active",
		});
	});

	it("grants the due reward of a paid order after 14 days, not before", async () => {
		seedReferral("pending");
		await payments.applyVerifiedPolarEvent(paidOrder());
		setSystemTime(at(13));
		expect(await payments.settleDueReferrals()).toMatchObject({
			due: 0,
			granted: 0,
		});
		expect(plans.has(REFERRER)).toBe(false);
		setSystemTime(at(14));
		expect(await payments.settleDueReferrals()).toMatchObject({
			due: 1,
			granted: 1,
		});
		expect(plans.get(REFERRER)?.tier).toBe("pro");
		// A second run finds nothing left to grant.
		expect(await payments.settleDueReferrals()).toMatchObject({
			due: 0,
			granted: 0,
		});
		expect(planWrites).toBe(1);
	});
});

describe("webhook signature", () => {
	const body = JSON.stringify({
		type: "order.paid",
		timestamp: NOW.toISOString(),
		data: paidOrder().data,
	});
	const request = (headers: Record<string, string>) =>
		new Request("https://api.test/api/billing/webhook", {
			method: "POST",
			headers: { "content-type": "application/json", ...headers },
			body,
		});

	it("is required before a payment event reaches a referral", async () => {
		seedReferral("pending");
		process.env.POLAR_WEBHOOK_SECRET = "polar-test-secret";
		const timestamp = String(Math.floor(NOW.getTime() / 1000));
		await expect(payments.handleWebhook(request({}))).rejects.toThrow();
		await expect(
			payments.handleWebhook(
				request({
					"webhook-id": "delivery-1",
					"webhook-timestamp": timestamp,
					"webhook-signature": "v1,bm90LWEtc2lnbmF0dXJl",
				})
			)
		).rejects.toThrow();
		delete process.env.POLAR_WEBHOOK_SECRET;
		await expect(payments.handleWebhook(request({}))).rejects.toThrow("secret");
		expect(referral()?.status).toBe("pending");
		expect(referral()?.orderId).toBeUndefined();
	});

	it("is the only way in: the order step takes no caller-made event without an order", async () => {
		seedReferral("pending");
		await noteReferralOrder({ type: "order.paid", userId: FRIEND });
		await noteReferralOrder({ type: "order.paid", orderId: "order-1" });
		await noteReferralOrder({
			type: "subscription.updated",
			orderId: "order-1",
			userId: FRIEND,
			amount: 900,
		});
		expect(referral()?.status).toBe("pending");
	});
});

describe("the referred user's discount at checkout", () => {
	const discountOf = (call = 0) => checkoutCreate.mock.calls[call]?.[0];

	it("counts as set up only when the setting holds an id", () => {
		expect(payments.referralDiscountReady({})).toBe(false);
		expect(payments.referralDiscountReady({ REFERRAL_DISCOUNT_ID: "" })).toBe(
			false
		);
		expect(payments.referralDiscountReady({ REFERRAL_DISCOUNT_ID: "  " })).toBe(
			false
		);
		expect(
			payments.referralDiscountReady({ REFERRAL_DISCOUNT_ID: "discount-1" })
		).toBe(true);
		// The reward switch is a different setting.
		expect(
			payments.referralDiscountReady({ REFERRAL_REWARDS_ENABLED: "true" })
		).toBe(false);
	});

	it("is applied to the first monthly Pro checkout of a referred user", async () => {
		seedReferral("pending");
		await payments.createCheckout(FRIEND, "pro", "monthly");
		expect(discountOf()).toMatchObject({
			products: ["pro-monthly-product"],
			externalCustomerId: FRIEND,
			discountId: "discount-referral",
		});
	});

	it("is not applied to yearly or Lifetime", async () => {
		seedReferral("pending");
		await payments.createCheckout(FRIEND, "pro", "yearly");
		await payments.createCheckout(FRIEND, "lifetime");
		expect(discountOf(0)).not.toHaveProperty("discountId");
		expect(discountOf(1)).not.toHaveProperty("discountId");
	});

	it("is not applied to a user who was not referred", async () => {
		seedReferral("pending");
		await payments.createCheckout(STRANGER, "pro", "monthly");
		await payments.createCheckout(REFERRER, "pro", "monthly");
		expect(discountOf(0)).not.toHaveProperty("discountId");
		expect(discountOf(1)).not.toHaveProperty("discountId");
	});

	it("is not applied to a rejected referral or after the first payment", async () => {
		seedReferral("rejected");
		expect(await referralDiscountFor(FRIEND, "pro", "monthly")).toBeNull();
		store.referrals.length = 0;
		seedReferral("qualified", at(-1));
		expect(await referralDiscountFor(FRIEND, "pro", "monthly")).toBeNull();
	});

	it("is given once: a user who already had a plan gets none", async () => {
		seedReferral("pending");
		plans.set(FRIEND, {
			_id: "plan-friend",
			userId: FRIEND,
			tier: "pro",
			status: "canceled",
			polarId: "polar-subscription",
			updatedAt: new Date(0),
		});
		await payments.createCheckout(FRIEND, "pro", "monthly");
		expect(discountOf()).not.toHaveProperty("discountId");
	});

	it("is off without the setting, and a failing lookup never blocks the sale", async () => {
		seedReferral("pending");
		delete process.env.REFERRAL_DISCOUNT_ID;
		await payments.createCheckout(FRIEND, "pro", "monthly");
		expect(discountOf(0)).not.toHaveProperty("discountId");

		process.env.REFERRAL_DISCOUNT_ID = "discount-referral";
		storeIsDown = true;
		const checkout = await payments.createCheckout(FRIEND, "pro", "monthly");
		expect(checkout.url).toBe("https://checkout.example.test/session");
		expect(discountOf(1)).not.toHaveProperty("discountId");
	});

	it("falls back to the plain checkout when Polar refuses the discount", async () => {
		seedReferral("pending");
		checkoutCreate.mockImplementationOnce(() =>
			Promise.reject(new Error("discount not found"))
		);
		const checkout = await payments.createCheckout(FRIEND, "pro", "monthly");
		expect(checkout.url).toBe("https://checkout.example.test/session");
		expect(checkoutCreate).toHaveBeenCalledTimes(2);
		expect(discountOf(1)).not.toHaveProperty("discountId");
	});
});
