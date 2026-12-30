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
	checkoutCreate,
	FRIEND,
	failWhen,
	payments,
	plans,
	REFERRER,
	referralDiscountFor,
	resetReferrals,
	restoreReferrals,
	STRANGER,
	seedReferral,
	store,
} from "./referral-rewards.fixtures.ts";

let storeIsDown = false;
failWhen({ store: () => storeIsDown });

beforeEach(() => {
	resetReferrals();
	storeIsDown = false;
});

afterEach(() => {
	setSystemTime();
});

afterAll(restoreReferrals);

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
