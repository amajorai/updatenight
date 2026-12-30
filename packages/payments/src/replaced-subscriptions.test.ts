import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
	spyOn,
} from "bun:test";
import {
	listSubscriptions,
	NOW,
	payments,
	planWrites,
	polarSubscriptions,
	type Row,
	resetSubscriptions,
	restoreSubscriptions,
	revoke,
	updateSubscription,
} from "./subscriptions.fixtures.ts";

beforeEach(resetSubscriptions);

afterEach(() => {
	setSystemTime();
});

afterAll(restoreSubscriptions);

const subscription = (extra: Row = {}): Row => ({
	id: "subscription-pro",
	status: "active",
	cancelAtPeriodEnd: false,
	metadata: {},
	product: { id: "pro-monthly-product", metadata: {} },
	...extra,
});

const buyLifetime = (data: Row = {}) =>
	payments.applyVerifiedPolarEvent({
		type: "order.paid",
		timestamp: NOW.toISOString(),
		data: {
			id: "order-lifetime",
			status: "paid",
			customer: { external_id: "user-1" },
			product: { id: "lifetime-product" },
			...data,
		},
	});

const stopped = () => updateSubscription.mock.calls.map(([request]) => request);

describe("a member with Pro who buys Lifetime", () => {
	it("is not billed for Pro again and keeps the time that is paid", async () => {
		polarSubscriptions.push(subscription());

		await buyLifetime();

		expect(planWrites[0]?.update).toMatchObject({ tier: "lifetime" });
		expect(listSubscriptions.mock.calls[0]?.[0]).toMatchObject({
			externalCustomerId: "user-1",
		});
		expect(stopped()).toEqual([
			{
				id: "subscription-pro",
				subscriptionUpdate: { cancelAtPeriodEnd: true },
			},
		]);
		expect(revoke).not.toHaveBeenCalled();
	});

	it("also stops one whose last payment failed, and an older Studio plan", async () => {
		polarSubscriptions.push(
			subscription({ id: "late", status: "past_due" }),
			subscription({
				id: "studio",
				product: { id: "old-product", metadata: { tier: "studio" } },
			})
		);

		await buyLifetime();

		expect(stopped().map((request) => request.id)).toEqual(["late", "studio"]);
	});

	it("leaves everything else alone", async () => {
		polarSubscriptions.push(
			subscription({ id: "ended", status: "canceled" }),
			subscription({ id: "ending", cancelAtPeriodEnd: true }),
			subscription({
				id: "sponsor",
				product: { id: "sponsor-product", metadata: { type: "sponsorship" } },
			})
		);

		await buyLifetime();

		expect(updateSubscription).not.toHaveBeenCalled();
	});

	it("finds a subscription of the same Polar customer by the account in its metadata", async () => {
		listSubscriptions.mockImplementation((request) =>
			Promise.resolve([
				{
					result: {
						items: request.customerId
							? [
									subscription({ id: "mine", metadata: { userId: "user-1" } }),
									subscription({
										id: "other",
										metadata: { userId: "user-2" },
									}),
									subscription({ id: "unknown" }),
								]
							: [],
					},
				},
			])
		);

		await buyLifetime({ customer_id: "customer-1" });
		listSubscriptions.mockImplementation(() =>
			Promise.resolve([{ result: { items: polarSubscriptions } }])
		);

		expect(stopped().map((request) => request.id)).toEqual(["mine"]);
	});

	it("fails the event when Polar is down, so it comes again and stops it then", async () => {
		polarSubscriptions.push(subscription());
		updateSubscription.mockImplementationOnce(() =>
			Promise.reject(Object.assign(new Error("down"), { statusCode: 503 }))
		);

		await expect(buyLifetime()).rejects.toThrow("down");
		// The plan is there already.
		expect(planWrites[0]?.update).toMatchObject({ tier: "lifetime" });

		await buyLifetime();
		expect(stopped()).toHaveLength(2);
	});

	it("says so in the log when Polar refuses the key, and keeps the plan", async () => {
		const log = spyOn(console, "error").mockImplementation(() => undefined);
		polarSubscriptions.push(subscription());
		updateSubscription.mockImplementationOnce(() =>
			Promise.reject(Object.assign(new Error("no"), { statusCode: 403 }))
		);

		await buyLifetime();

		expect(planWrites[0]?.update).toMatchObject({ tier: "lifetime" });
		const lines = log.mock.calls
			.map(([line]) => String(line))
			.filter((line) => line.includes("may still be billed"));
		expect(lines).toHaveLength(1);
		expect(lines[0]).not.toContain("user-1");
		log.mockRestore();
	});

	it("goes on with the next one when a subscription has just ended", async () => {
		polarSubscriptions.push(subscription(), subscription({ id: "second" }));
		updateSubscription.mockImplementationOnce(() =>
			Promise.reject(
				Object.assign(new Error("over"), {
					name: "AlreadyCanceledSubscription",
					statusCode: 403,
				})
			)
		);

		await buyLifetime();

		expect(stopped().map((request) => request.id)).toContain("second");
	});

	it("asks Polar nothing for an order that is not paid", async () => {
		await buyLifetime({ status: "pending" });

		expect(listSubscriptions).not.toHaveBeenCalled();
	});
});
