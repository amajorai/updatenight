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
	payments,
	readStoredSubscription,
	resetPlanPayments,
	restorePlanPayments,
	subscriptionUpdate,
} from "./plan-payments.fixtures.ts";

// The stored subscription of the user an event is about.
let storedSubscription: Record<string, unknown> | null = null;
readStoredSubscription(() => storedSubscription);

beforeEach(() => {
	storedSubscription = null;
	resetPlanPayments();
});

afterEach(() => {
	setSystemTime();
});

afterAll(restorePlanPayments);

describe("Project Pack payments", () => {
	it("grants a deterministic 30-day Pro entitlement after an order is paid", async () => {
		const paidAt = "2026-09-25T00:00:00.000Z";
		// Signature checks live in handleWebhook; these cases cover how an
		// already verified event is applied.
		const event = {
			type: "order.paid",
			timestamp: paidAt,
			data: {
				created_at: "2026-09-24T00:00:00.000Z",
				customer: { external_id: "user-1" },
				id: "order-1",
				metadata: { type: "project-pack", userId: "user-1" },
				paid_at: paidAt,
			},
		};

		await payments.applyVerifiedPolarEvent(event);
		await payments.applyVerifiedPolarEvent(event);

		const entitlement = {
			userId: "user-1",
			tier: "pro",
			status: "active",
			polarId: "order-1",
			currentPeriodEnd: new Date("2026-10-25T00:00:00.000Z"),
			expiresAt: new Date("2026-10-25T00:00:00.000Z"),
		};
		expect(subscriptionUpdate).toHaveBeenCalledTimes(2);
		expect(subscriptionUpdate).toHaveBeenNthCalledWith(
			1,
			{ userId: "user-1", refundedOrderIds: { $ne: "order-1" } },
			entitlement,
			{ upsert: true }
		);
		expect(subscriptionUpdate).toHaveBeenNthCalledWith(
			2,
			{ userId: "user-1", refundedOrderIds: { $ne: "order-1" } },
			entitlement,
			{ upsert: true }
		);
	});

	it("uses the external customer ID on Polar subscription events", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "subscription.created",
			data: {
				id: "subscription-1",
				status: "active",
				customer: { external_id: "user-2" },
				product: { metadata: { tier: "studio" } },
			},
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-2" },
			expect.objectContaining({ tier: "studio", status: "active" }),
			{ upsert: true }
		);
	});

	it("does not grant a pack for an order of another product", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "order.paid",
			timestamp: "2026-09-25T00:00:00.000Z",
			data: {
				id: "order-cheap",
				status: "paid",
				customer: { external_id: "user-1" },
				// Checkout metadata alone does not make an order a pack.
				metadata: { type: "project-pack", userId: "user-1" },
				paid_at: "2026-09-25T00:00:00.000Z",
				product: { id: "some-cheaper-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("does not grant a pack before the order is paid", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "order.created",
			data: {
				id: "order-1",
				metadata: { type: "project-pack", userId: "user-1" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});
});

describe("plan of a subscription event", () => {
	it("takes the plan from a configured product id before the metadata", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "subscription-2",
				status: "active",
				customer: { external_id: "user-2" },
				product: { id: "studio-monthly-product", metadata: { tier: "pro" } },
			},
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-2" },
			expect.objectContaining({ tier: "studio", status: "active" }),
			{ upsert: true }
		);
	});

	it("keeps existing Studio and Team subscribers on their plan at renewal", async () => {
		for (const [productId, tier] of [
			["studio-yearly-product", "studio"],
			["team-product", "team"],
		]) {
			subscriptionUpdate.mockClear();
			await payments.applyVerifiedPolarEvent({
				type: "subscription.updated",
				data: {
					id: "subscription-legacy",
					status: "active",
					current_period_end: "2026-12-27T00:00:00.000Z",
					customer: { external_id: "user-3" },
					product: { id: productId },
				},
			});

			expect(subscriptionUpdate).toHaveBeenCalledWith(
				{ userId: "user-3" },
				expect.objectContaining({
					tier,
					status: "active",
					currentPeriodEnd: new Date("2026-12-27T00:00:00.000Z"),
				}),
				{ upsert: true }
			);
		}
	});

	it("gives no plan for a product that is not one of the plans", async () => {
		for (const product of [
			undefined,
			{},
			{ id: "product-of-another-site" },
			{ id: "product-of-another-site", metadata: {} },
			{ id: "product-of-another-site", metadata: { tier: "enterprise" } },
			{ id: "product-of-another-site", metadata: { tier: "free" } },
			{ id: "sponsor-starter-product" },
		]) {
			await payments.applyVerifiedPolarEvent({
				type: "subscription.created",
				data: {
					id: "subscription-other",
					status: "active",
					customer: { external_id: "user-4" },
					product,
				},
			});
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});
});

describe("Lifetime purchase", () => {
	const paidOrder = {
		type: "order.paid",
		timestamp: "2026-11-27T12:00:00.000Z",
		data: {
			id: "order-lifetime",
			status: "paid",
			customer: { external_id: "user-5" },
			product: { id: "lifetime-product" },
		},
	};
	const lifetime = {
		userId: "user-5",
		tier: "lifetime",
		status: "active",
		polarId: "order-lifetime",
		currentPeriodEnd: null,
		expiresAt: null,
	};

	it("grants Lifetime for a paid order of the lifetime product and clears old end dates", async () => {
		await payments.applyVerifiedPolarEvent(paidOrder);

		expect(subscriptionUpdate).toHaveBeenCalledTimes(1);
		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-5", refundedOrderIds: { $ne: "order-lifetime" } },
			lifetime,
			{ upsert: true }
		);
	});

	it("writes the same row when the event is delivered again", async () => {
		await payments.applyVerifiedPolarEvent(paidOrder);
		storedSubscription = lifetime;
		await payments.applyVerifiedPolarEvent(paidOrder);

		expect(subscriptionUpdate).toHaveBeenCalledTimes(2);
		expect(subscriptionUpdate.mock.calls[1]).toEqual(
			subscriptionUpdate.mock.calls[0]
		);
	});

	it("grants nothing for an order that is not paid", async () => {
		for (const event of [
			{ ...paidOrder, type: "order.created" },
			{ ...paidOrder, data: { ...paidOrder.data, status: "pending" } },
			{ ...paidOrder, data: { ...paidOrder.data, status: "refunded" } },
			{ ...paidOrder, data: { ...paidOrder.data, status: undefined } },
		]) {
			await payments.applyVerifiedPolarEvent(event);
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("grants nothing for a paid order of another product or without a buyer", async () => {
		await payments.applyVerifiedPolarEvent({
			...paidOrder,
			data: { ...paidOrder.data, product: { id: "pro-yearly-product" } },
		});
		await payments.applyVerifiedPolarEvent({
			...paidOrder,
			data: { ...paidOrder.data, product: { id: "product-of-another-site" } },
		});
		await payments.applyVerifiedPolarEvent({
			...paidOrder,
			data: { ...paidOrder.data, customer: {} },
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("is not replaced or canceled by events of an older subscription", async () => {
		storedSubscription = lifetime;

		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "old-pro-subscription",
				status: "active",
				current_period_end: "2026-12-01T00:00:00.000Z",
				customer: { external_id: "user-5" },
				product: { id: "pro-monthly-product" },
			},
		});
		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: {
				id: "old-pro-subscription",
				status: "canceled",
				customer: { external_id: "user-5" },
				product: { id: "pro-monthly-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("still cancels an ordinary subscription", async () => {
		storedSubscription = {
			tier: "pro",
			status: "active",
			polarId: "subscription-9",
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: { id: "subscription-9", customer: { external_id: "user-6" } },
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-6", polarId: "subscription-9" },
			{ status: "canceled" }
		);
	});
});
