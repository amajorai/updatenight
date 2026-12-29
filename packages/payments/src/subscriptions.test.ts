import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	type Mock,
	mock,
	setSystemTime,
	spyOn,
} from "bun:test";
import { tierOfSubscription } from "@updatenight/config";

// Plan state that index.test.ts does not reach: cancelling at Polar, the
// founding thank-you email, events without a buyer, and what a subscription
// event does to the plan of the same subscription. Polar, the database and
// the mail package are stubs; the clock is fixed.

const KEYS = [
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO",
	"POLAR_PRODUCT_PRO_MONTHLY",
	"POLAR_PRODUCT_PROJECT_PACK",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
process.env.SKIP_ENV_VALIDATION = "1";

const NOW = new Date("2026-10-15T15:00:00.000Z");
const DAY = 86_400_000;
const PERIOD_END = "2026-11-10T00:00:00.000Z";

type Row = Record<string, unknown>;

const revoke = mock(async (_request: { id: string }) => ({}));
class TestPolar {
	subscriptions = { revoke };
}

// The row `Subscription.findOne({ userId }).lean()` gives.
let storedPlan: Row | null = null;
// The document `Subscription.findOne({ userId, status: "active" })` gives.
let activeDocument: (Row & { save: () => Promise<void> }) | null = null;
const planReads: Row[] = [];
const planWrites: { filter: Row; update: Row }[] = [];
// What the row was before a write, as findOneAndUpdate returns it.
let rowBeforeWrite: Row | null = null;

let account: Row | null = null;
const accountReads: Row[] = [];
const sendFoundingThankYou = mock(async (_to: Row) => undefined);

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Subscription: {
		findOne: (filter: Row) => {
			planReads.push(filter);
			if ("status" in filter) {
				return Promise.resolve(activeDocument);
			}
			return { lean: async () => storedPlan };
		},
		findOneAndUpdate: (filter: Row, update: Row) => {
			planWrites.push({ filter, update });
			return Promise.resolve(rowBeforeWrite);
		},
	},
	// An account is found by its _id: better-auth stores no `id` field.
	User: {
		findById: (id: string) => {
			accountReads.push({ id });
			return { select: () => ({ lean: async () => account }) };
		},
	},
}));
mock.module("@updatenight/email", () => ({ sendFoundingThankYou }));

const payments = await import("./index.ts");

beforeEach(() => {
	setSystemTime(NOW);
	process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
	process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
	process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
	process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
	process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
	storedPlan = null;
	activeDocument = null;
	rowBeforeWrite = null;
	account = { id: "user-1", email: "ada@example.com", name: "Ada" };
	planReads.length = 0;
	planWrites.length = 0;
	accountReads.length = 0;
	revoke.mockClear();
	sendFoundingThankYou.mockClear();
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
	for (const key of KEYS) {
		if (original[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = original[key];
		}
	}
});

describe("cancelling a subscription from this site", () => {
	const saved = mock(async () => undefined);
	const running = (extra: Row = {}) => ({
		userId: "user-1",
		tier: "pro",
		status: "active",
		polarId: "subscription-1",
		save: saved,
		...extra,
	});

	beforeEach(() => {
		saved.mockClear();
	});

	it("revokes the running subscription of that user at Polar, then marks it canceled", async () => {
		activeDocument = running();

		await payments.cancelSubscription("user-1");

		expect(planReads).toEqual([{ userId: "user-1", status: "active" }]);
		expect(revoke).toHaveBeenCalledTimes(1);
		expect(revoke).toHaveBeenCalledWith({ id: "subscription-1" });
		expect(activeDocument.status).toBe("canceled");
		expect(saved).toHaveBeenCalledTimes(1);
	});

	it("does nothing for an account without a running subscription or without a Polar id", async () => {
		await payments.cancelSubscription("user-1");

		activeDocument = running({ polarId: undefined });
		await payments.cancelSubscription("user-1");

		expect(revoke).not.toHaveBeenCalled();
		expect(saved).not.toHaveBeenCalled();
		expect(activeDocument.status).toBe("active");
	});

	it("leaves the plan as it is when Polar refuses to revoke", async () => {
		activeDocument = running();
		revoke.mockImplementationOnce(() =>
			Promise.reject(new Error("Polar is down"))
		);

		await expect(payments.cancelSubscription("user-1")).rejects.toThrow(
			"Polar is down"
		);

		expect(activeDocument.status).toBe("active");
		expect(saved).not.toHaveBeenCalled();
	});

	it("is not configured without an access token and reads nothing", async () => {
		activeDocument = running();
		delete process.env.POLAR_ACCESS_TOKEN;

		await expect(payments.cancelSubscription("user-1")).rejects.toBeInstanceOf(
			payments.CheckoutNotConfiguredError
		);

		expect(planReads).toHaveLength(0);
		expect(revoke).not.toHaveBeenCalled();
	});
});

describe("founding thank-you email", () => {
	const lifetimeOrder = {
		type: "order.paid",
		timestamp: NOW.toISOString(),
		data: {
			id: "order-lifetime",
			status: "paid",
			customer: { external_id: "user-1" },
			product: { id: "lifetime-product" },
		},
	};

	it("goes to the account of the buyer when Lifetime is granted", async () => {
		await payments.applyVerifiedPolarEvent(lifetimeOrder);

		expect(planWrites).toHaveLength(1);
		expect(accountReads).toEqual([{ id: "user-1" }]);
		expect(sendFoundingThankYou).toHaveBeenCalledTimes(1);
		expect(sendFoundingThankYou).toHaveBeenCalledWith({
			email: "ada@example.com",
			name: "Ada",
		});
	});

	it("is not sent a second time when Polar delivers the same order again", async () => {
		await payments.applyVerifiedPolarEvent(lifetimeOrder);
		rowBeforeWrite = { tier: "lifetime", polarId: "order-lifetime" };
		await payments.applyVerifiedPolarEvent(lifetimeOrder);

		expect(planWrites).toHaveLength(2);
		expect(sendFoundingThankYou).toHaveBeenCalledTimes(1);
	});

	it("is sent when Lifetime replaces an earlier plan", async () => {
		rowBeforeWrite = { tier: "pro", polarId: "subscription-1" };

		await payments.applyVerifiedPolarEvent(lifetimeOrder);

		expect(sendFoundingThankYou).toHaveBeenCalledTimes(1);
	});

	it("never fails the webhook, and the plan is granted all the same", async () => {
		sendFoundingThankYou.mockImplementationOnce(() =>
			Promise.reject(new Error("mail provider is down"))
		);
		await payments.applyVerifiedPolarEvent(lifetimeOrder);

		account = null;
		await payments.applyVerifiedPolarEvent(lifetimeOrder);

		account = { id: "user-1" };
		await payments.applyVerifiedPolarEvent(lifetimeOrder);

		expect(planWrites).toHaveLength(3);
		for (const write of planWrites) {
			expect(write.update).toMatchObject({
				tier: "lifetime",
				status: "active",
			});
		}
		// Only the first of the three had an address to write to.
		expect(sendFoundingThankYou).toHaveBeenCalledTimes(1);
	});

	it("is not sent for any other plan", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "subscription.created",
			data: {
				id: "subscription-1",
				status: "active",
				customer: { external_id: "user-1" },
				product: { id: "pro-monthly-product" },
			},
		});

		expect(planWrites).toHaveLength(1);
		expect(sendFoundingThankYou).not.toHaveBeenCalled();
	});
});

describe("events that name no buyer", () => {
	it("read and write nothing for a subscription event", async () => {
		for (const type of [
			"subscription.created",
			"subscription.updated",
			"subscription.canceled",
		]) {
			await payments.applyVerifiedPolarEvent({
				type,
				data: {
					id: "subscription-1",
					status: "active",
					customer: {},
					product: { id: "pro-monthly-product" },
				},
			});
		}

		expect(planReads).toHaveLength(0);
		expect(planWrites).toHaveLength(0);
	});

	it("grant no Project Pack without a buyer, an order id or a readable date", async () => {
		const pack = {
			id: "order-pack",
			status: "paid",
			customer: { external_id: "user-1" },
			metadata: { type: "project-pack" },
			paid_at: "2026-10-01T00:00:00.000Z",
			product: { id: "project-pack-product" },
		};
		for (const data of [
			{ ...pack, customer: {} },
			{ ...pack, id: undefined },
			{ ...pack, paid_at: "not a date" },
		]) {
			await payments.applyVerifiedPolarEvent({ type: "order.paid", data });
		}

		expect(planWrites).toHaveLength(0);
	});
});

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
			{ userId: "user-1" },
		]);
		expect(planWrites[0]?.update).toMatchObject({
			currentPeriodEnd: new Date("2026-12-10T00:00:00.000Z"),
		});
		expect(planWrites[1]?.update).toEqual({ status: "canceled" });
	});

	it("gets Lifetime from a paid order whose customer has no external id", async () => {
		await payments.applyVerifiedPolarEvent(lifetimeOrder());

		expect(planWrites).toHaveLength(1);
		expect(planWrites[0]?.filter).toEqual({ userId: "user-1" });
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
			expect(planWrites[0]?.filter).toEqual({ userId: "user-2" });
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
			{ filter: { userId: "user-2" }, update: { status: "canceled" } },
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

describe("Project Pack period", () => {
	const pack = (data: Row, timestamp?: string) => ({
		type: "order.paid",
		timestamp,
		data: {
			id: "order-pack",
			status: "paid",
			customer: { external_id: "user-1" },
			metadata: { type: "project-pack" },
			product: { id: "project-pack-product" },
			...data,
		},
	});

	it("runs 30 days from the payment, else from the event, else from the order", async () => {
		await payments.applyVerifiedPolarEvent(
			pack(
				{
					paid_at: "2026-10-03T00:00:00.000Z",
					created_at: "2026-10-01T00:00:00.000Z",
				},
				"2026-10-02T00:00:00.000Z"
			)
		);
		await payments.applyVerifiedPolarEvent(
			pack(
				{ created_at: "2026-10-01T00:00:00.000Z" },
				"2026-10-02T00:00:00.000Z"
			)
		);
		await payments.applyVerifiedPolarEvent(
			pack({ created_at: "2026-10-01T00:00:00.000Z" })
		);

		expect(planWrites.map((write) => write.update.expiresAt)).toEqual([
			new Date("2026-11-02T00:00:00.000Z"),
			new Date("2026-11-01T00:00:00.000Z"),
			new Date("2026-10-31T00:00:00.000Z"),
		]);
		for (const write of planWrites) {
			expect(write.update.currentPeriodEnd).toEqual(write.update.expiresAt);
		}
	});

	it("gives a plan that is already over when the order is delivered more than 30 days late", async () => {
		await payments.applyVerifiedPolarEvent(
			pack({ paid_at: new Date(NOW.getTime() - 31 * DAY).toISOString() })
		);

		expect(planWrites).toHaveLength(1);
		expect(tierOfSubscription(planWrites[0]?.update)).toBe("free");
	});
});

describe("events of the subscription a plan came from", () => {
	const running = {
		tier: "pro",
		status: "active",
		polarId: "subscription-1",
		currentPeriodEnd: new Date(PERIOD_END),
	};
	const event = (type: string, data: Row = {}) => ({
		type,
		data: {
			id: "subscription-1",
			status: "active",
			current_period_end: PERIOD_END,
			customer: { external_id: "user-1" },
			product: { id: "pro-monthly-product" },
			...data,
		},
	});

	it("stop the plan when the subscription is past due, unpaid or canceled", async () => {
		for (const status of ["past_due", "unpaid", "canceled", "incomplete"]) {
			planWrites.length = 0;
			storedPlan = running;

			await payments.applyVerifiedPolarEvent(
				event("subscription.updated", { status })
			);

			expect(planWrites).toHaveLength(1);
			expect(planWrites[0]?.filter).toEqual({ userId: "user-1" });
			expect(planWrites[0]?.update).toMatchObject({ tier: "pro", status });
			expect(tierOfSubscription(planWrites[0]?.update)).toBe("free");
		}
	});

	it("extend the plan to the new period end at renewal", async () => {
		storedPlan = running;

		await payments.applyVerifiedPolarEvent(
			event("subscription.updated", {
				current_period_end: "2026-12-10T00:00:00.000Z",
			})
		);

		expect(planWrites[0]?.update).toMatchObject({
			tier: "pro",
			status: "active",
			polarId: "subscription-1",
			currentPeriodEnd: new Date("2026-12-10T00:00:00.000Z"),
		});
		expect(tierOfSubscription(planWrites[0]?.update)).toBe("pro");
	});

	it("end the plan when the cancel event says the subscription is over", async () => {
		storedPlan = running;

		await payments.applyVerifiedPolarEvent(
			event("subscription.canceled", { status: "canceled" })
		);

		expect(planWrites).toEqual([
			{ filter: { userId: "user-1" }, update: { status: "canceled" } },
		]);
	});

	// BUG (reported for Security, see findings/tests-auth.md): Polar sends
	// `subscription.canceled` when a customer cancels for the end of the paid
	// period; the subscription is still active and paid until then. The handler
	// ends the plan at once. Sponsorships already handle this case. Remove
	// `.failing` with the fix.
	it.failing("keep the plan until the paid period ends when the customer cancels for that date", async () => {
		storedPlan = running;

		await payments.applyVerifiedPolarEvent(
			event("subscription.canceled", {
				status: "active",
				cancel_at_period_end: true,
			})
		);

		for (const write of planWrites) {
			expect(write.update.status).not.toBe("canceled");
		}
	});
});
