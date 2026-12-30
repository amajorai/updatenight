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
	ORDINARY_DAY,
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

describe("what a buyer already holds", () => {
	const future = new Date("2099-01-01T00:00:00.000Z");
	const packOrder = (id: string) => ({
		type: "order.paid",
		timestamp: "2026-09-25T00:00:00.000Z",
		data: {
			id,
			status: "paid",
			customer: { external_id: "user-7" },
			metadata: { type: "project-pack", userId: "user-7" },
			paid_at: "2026-09-25T00:00:00.000Z",
			product: { id: "project-pack-product" },
		},
	});

	it("keeps a subscriber on their plan at renewal when the product id is no longer configured", async () => {
		for (const tier of ["pro", "studio", "team"]) {
			subscriptionUpdate.mockClear();
			storedSubscription = {
				tier,
				status: "active",
				polarId: "subscription-old-price",
				// The paid period has just ended; the renewal extends it.
				currentPeriodEnd: new Date(ORDINARY_DAY.getTime() - 60_000),
			};

			await payments.applyVerifiedPolarEvent({
				type: "subscription.updated",
				data: {
					id: "subscription-old-price",
					status: "active",
					current_period_end: "2027-01-27T00:00:00.000Z",
					customer: { external_id: "user-7" },
					product: { id: "product-that-was-replaced" },
				},
			});

			expect(subscriptionUpdate).toHaveBeenCalledWith(
				{ userId: "user-7" },
				expect.objectContaining({
					tier,
					status: "active",
					polarId: "subscription-old-price",
					currentPeriodEnd: new Date("2027-01-27T00:00:00.000Z"),
				}),
				{ upsert: true }
			);
		}
	});

	it("never starts or raises a plan from a product that is not configured", async () => {
		for (const stored of [
			null,
			{ tier: "pro", status: "canceled", polarId: "another-subscription" },
			{ tier: "studio", status: "active", polarId: "another-subscription" },
			{ tier: "free", status: "active", polarId: "subscription-new" },
			{ tier: "enterprise", status: "active", polarId: "subscription-new" },
			{ tier: "pro", status: "active" },
		]) {
			storedSubscription = stored;
			await payments.applyVerifiedPolarEvent({
				type: "subscription.created",
				data: {
					id: "subscription-new",
					status: "active",
					customer: { external_id: "user-7" },
					product: { id: "product-of-another-site" },
				},
			});
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("keeps a Project Pack when an older subscription is canceled or ends", async () => {
		storedSubscription = {
			tier: "pro",
			status: "active",
			polarId: "order-pack",
			currentPeriodEnd: future,
			expiresAt: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: {
				id: "old-pro-subscription",
				status: "canceled",
				customer: { external_id: "user-7" },
				product: { id: "pro-monthly-product" },
			},
		});
		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "old-pro-subscription",
				status: "canceled",
				customer: { external_id: "user-7" },
				product: { id: "pro-monthly-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("keeps a running Studio subscription when another subscription of the user ends", async () => {
		storedSubscription = {
			tier: "studio",
			status: "active",
			polarId: "studio-subscription",
			currentPeriodEnd: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: { id: "other-subscription", customer: { external_id: "user-7" } },
		});
		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "other-subscription",
				status: "past_due",
				customer: { external_id: "user-7" },
				product: { id: "pro-yearly-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("still cancels the Studio subscription the row came from", async () => {
		storedSubscription = {
			tier: "studio",
			status: "active",
			polarId: "studio-subscription",
			currentPeriodEnd: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: { id: "studio-subscription", customer: { external_id: "user-7" } },
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-7", polarId: "studio-subscription" },
			{ status: "canceled" }
		);
	});

	it("lets a new running subscription replace a Project Pack", async () => {
		storedSubscription = {
			tier: "pro",
			status: "active",
			polarId: "order-pack",
			currentPeriodEnd: future,
			expiresAt: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.created",
			data: {
				id: "new-pro-subscription",
				status: "active",
				current_period_end: "2027-01-27T00:00:00.000Z",
				customer: { external_id: "user-7" },
				product: { id: "pro-monthly-product" },
			},
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-7" },
			expect.objectContaining({
				tier: "pro",
				status: "active",
				polarId: "new-pro-subscription",
				expiresAt: null,
			}),
			{ upsert: true }
		);
	});

	it("does not let a pack order that is delivered again take away a later plan", async () => {
		for (const stored of [
			{ tier: "lifetime", status: "active", polarId: "order-lifetime" },
			{
				tier: "studio",
				status: "active",
				polarId: "studio-subscription",
				currentPeriodEnd: future,
			},
			{
				tier: "pro",
				status: "active",
				polarId: "a-newer-pack-order",
				currentPeriodEnd: future,
				expiresAt: future,
			},
		]) {
			storedSubscription = stored;
			await payments.applyVerifiedPolarEvent(packOrder("order-old-pack"));
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("honours a paid pack for an account whose earlier plan has ended or was canceled", async () => {
		for (const stored of [
			{ tier: "pro", status: "canceled", polarId: "old-subscription" },
			{
				tier: "pro",
				status: "active",
				polarId: "old-subscription",
				currentPeriodEnd: new Date(ORDINARY_DAY.getTime() - 60_000),
			},
		]) {
			subscriptionUpdate.mockClear();
			storedSubscription = stored;
			await payments.applyVerifiedPolarEvent(packOrder("order-pack-2"));

			expect(subscriptionUpdate).toHaveBeenCalledWith(
				{ userId: "user-7", refundedOrderIds: { $ne: "order-pack-2" } },
				expect.objectContaining({
					tier: "pro",
					status: "active",
					polarId: "order-pack-2",
				}),
				{ upsert: true }
			);
		}
	});
});
