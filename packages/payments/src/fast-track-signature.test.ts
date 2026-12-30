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
	date,
	findRequest,
	order,
	payments,
	REQUEST_ID,
	requestWrites,
	resetFastTrack,
	restoreFastTrack,
	signedRequest,
	subscriptionWrites,
	updateRequest,
} from "./fast-track.fixtures.ts";

beforeEach(resetFastTrack);

afterEach(() => {
	setSystemTime();
});

afterAll(restoreFastTrack);

describe("fast-track webhook through the signature check", () => {
	const event = { type: "order.paid", timestamp: date, data: order() };

	it("does nothing for a forged, unsigned or altered event", async () => {
		await expect(
			payments.handleWebhook(await signedRequest(event, { unsigned: true }))
		).rejects.toThrow();
		await expect(
			payments.handleWebhook(
				await signedRequest(event, { signWith: "another-secret" })
			)
		).rejects.toThrow();
		await expect(
			payments.handleWebhook(await signedRequest(event, { tamper: true }))
		).rejects.toThrow();
		delete process.env.POLAR_WEBHOOK_SECRET;
		await expect(
			payments.handleWebhook(await signedRequest(event))
		).rejects.toThrow();

		expect(updateRequest).not.toHaveBeenCalled();
		expect(findRequest).not.toHaveBeenCalled();
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("marks the request for a signed paid order as Polar sends it", async () => {
		await payments.handleWebhook(await signedRequest(event));

		expect(requestWrites).toEqual([
			[
				{ _id: REQUEST_ID, userId: "owner", priority: { $ne: true } },
				{
					$set: {
						priority: true,
						priorityPaidAt: new Date(date),
						priorityOrderId: "order-fast-track",
					},
				},
			],
		]);
	});

	it("does nothing for a signed order that is not paid or is for another product", async () => {
		await payments.handleWebhook(
			await signedRequest({
				type: "order.created",
				timestamp: date,
				data: order({ status: "pending", paid: false }),
			})
		);
		await payments.handleWebhook(
			await signedRequest({
				type: "order.paid",
				timestamp: date,
				data: order({
					product_id: "some-cheaper-product",
					product: { ...order().product, id: "some-cheaper-product" },
				}),
			})
		);

		expect(updateRequest).not.toHaveBeenCalled();
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("grants Lifetime for a signed paid order of the lifetime product as Polar sends it", async () => {
		await payments.handleWebhook(
			await signedRequest({
				type: "order.paid",
				timestamp: date,
				data: order({
					id: "order-lifetime",
					metadata: {},
					product_id: "lifetime-product",
					product: { ...order().product, id: "lifetime-product" },
				}),
			})
		);

		expect(subscriptionWrites).toEqual([
			[
				{ userId: "owner", refundedOrderIds: { $ne: "order-lifetime" } },
				{
					userId: "owner",
					tier: "lifetime",
					status: "active",
					polarId: "order-lifetime",
					currentPeriodEnd: null,
					expiresAt: null,
				},
				{ upsert: true },
			],
		]);
		expect(updateRequest).not.toHaveBeenCalled();
	});
});
