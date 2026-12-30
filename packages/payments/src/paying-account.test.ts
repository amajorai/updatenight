import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	type Mock,
	setSystemTime,
	spyOn,
} from "bun:test";
import {
	accountReads,
	NOW,
	PERIOD_END,
	payments,
	planReads,
	planWrites,
	type Row,
	readStored,
	resetSubscriptions,
	restoreSubscriptions,
	sendFoundingThankYou,
} from "./subscriptions.fixtures.ts";

// The row `Subscription.findOne({ userId }).lean()` gives.
let storedPlan: Row | null = null;
readStored({ storedPlan: () => storedPlan });

beforeEach(() => {
	resetSubscriptions();
	storedPlan = null;
});

afterEach(() => {
	setSystemTime();
});

afterAll(restoreSubscriptions);

// Polar puts an order on an existing customer of the email typed at checkout
// and keeps that customer's external id, which may be none or another
// account's. The plan checkout writes the paying account into the metadata.
describe("the account that paid, named in the checkout metadata", () => {
	const subscription = (type: string, data: Row = {}) => ({
		type,
		data: {
			id: "subscription-1",
			status: "active",
			current_period_end: PERIOD_END,
			customer: { email: "ada@example.com" },
			metadata: { userId: "user-1" },
			product: { id: "pro-monthly-product" },
			...data,
		},
	});
	const lifetimeOrder = (data: Row = {}) => ({
		type: "order.paid",
		timestamp: NOW.toISOString(),
		data: {
			id: "order-lifetime",
			status: "paid",
			customer: { email: "ada@example.com" },
			metadata: { userId: "user-1" },
			product: { id: "lifetime-product" },
			...data,
		},
	});
	let warn: Mock<typeof console.warn>;

	beforeEach(() => {
		warn = spyOn(console, "warn").mockImplementation(() => undefined);
	});

	afterEach(() => {
		warn.mockRestore();
	});

	it("gets the plan of a subscription whose customer has no external id", async () => {
		for (const customer of [
			{ email: "ada@example.com" },
			{ email: "ada@example.com", external_id: undefined },
			{ email: "ada@example.com", external_id: null },
			{ email: "ada@example.com", external_id: "" },
		]) {
			planWrites.length = 0;
			await payments.applyVerifiedPolarEvent(
				subscription("subscription.created", { customer })
			);

			expect(planWrites).toHaveLength(1);
			expect(planWrites[0]?.filter).toEqual({ userId: "user-1" });
			expect(planWrites[0]?.update).toMatchObject({
				userId: "user-1",
				tier: "pro",
				status: "active",
				polarId: "subscription-1",
			});
		}
		expect(warn).not.toHaveBeenCalled();
	});

	it("keeps and ends that plan with the later events of the same subscription", async () => {
		storedPlan = {
			tier: "pro",
			status: "active",
			polarId: "subscription-1",
			currentPeriodEnd: new Date(PERIOD_END),
		};

		await payments.applyVerifiedPolarEvent(
			subscription("subscription.updated", {
				current_period_end: "2026-12-10T00:00:00.000Z",
			})
		);
		await payments.applyVerifiedPolarEvent(
			subscription("subscription.canceled", { status: "canceled" })
		);

		expect(planWrites.map((write) => write.filter)).toEqual([
			{ userId: "user-1" },
			{ userId: "user-1", polarId: "subscription-1" },
		]);
		expect(planWrites[0]?.update).toMatchObject({
			currentPeriodEnd: new Date("2026-12-10T00:00:00.000Z"),
		});
		expect(planWrites[1]?.update).toEqual({ status: "canceled" });
	});

	it("gets Lifetime from a paid order whose customer has no external id", async () => {
		await payments.applyVerifiedPolarEvent(lifetimeOrder());

		expect(planWrites).toHaveLength(1);
		expect(planWrites[0]?.filter).toMatchObject({ userId: "user-1" });
		expect(planWrites[0]?.update).toMatchObject({
			userId: "user-1",
			tier: "lifetime",
			status: "active",
			polarId: "order-lifetime",
		});
		expect(accountReads).toEqual([{ id: "user-1" }]);
		expect(sendFoundingThankYou).toHaveBeenCalledTimes(1);
		expect(warn).not.toHaveBeenCalled();
	});

	it("never moves a plan away from the account the customer's external id names", async () => {
		for (const event of [
			subscription("subscription.created", {
				customer: { email: "ada@example.com", external_id: "user-2" },
			}),
			subscription("subscription.created", {
				customer: {},
				customer_external_id: "user-2",
			}),
			lifetimeOrder({
				customer: { email: "ada@example.com", external_id: "user-2" },
			}),
		]) {
			planWrites.length = 0;
			warn.mockClear();

			await payments.applyVerifiedPolarEvent(event);

			expect(planWrites).toHaveLength(1);
			expect(planWrites[0]?.filter).toMatchObject({ userId: "user-2" });
			expect(planWrites[0]?.update).toMatchObject({ userId: "user-2" });
			expect(warn).toHaveBeenCalledTimes(1);
		}
		expect(planReads).not.toContainEqual({ userId: "user-1" });
	});

	it("does not cancel the plan of the account the metadata names when the external id names another", async () => {
		storedPlan = {
			tier: "pro",
			status: "active",
			polarId: "subscription-1",
			currentPeriodEnd: new Date(PERIOD_END),
		};

		await payments.applyVerifiedPolarEvent(
			subscription("subscription.canceled", {
				status: "canceled",
				customer: { email: "ada@example.com", external_id: "user-2" },
			})
		);

		expect(planWrites).toEqual([
			{
				filter: { userId: "user-2", polarId: "subscription-1" },
				update: { status: "canceled" },
			},
		]);
		expect(planReads).not.toContainEqual({ userId: "user-1" });
	});

	it("names nobody with metadata that is not an account id", async () => {
		for (const userId of [undefined, null, "", 42, true, { id: "user-1" }]) {
			await payments.applyVerifiedPolarEvent(
				subscription("subscription.created", { metadata: { userId } })
			);
			await payments.applyVerifiedPolarEvent(
				lifetimeOrder({ metadata: { userId } })
			);
		}

		expect(planReads).toHaveLength(0);
		expect(planWrites).toHaveLength(0);
	});
});
