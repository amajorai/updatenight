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
	noteReferralOrder,
	payments,
	plans,
	planWrites,
	REFERRER,
	referral,
	resetReferrals,
	restoreReferrals,
	STRANGER,
	seedReferral,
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
