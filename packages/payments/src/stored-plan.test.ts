import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
	spyOn,
} from "bun:test";
import { tierOfSubscription } from "@updatenight/config";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";

// Which events end a plan and which leave it alone, on rows that change the
// way the database changes them: one row per user, filters and upserts.

const env = savedEnv(
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO_MONTHLY",
	"POLAR_PRODUCT_PROJECT_PACK",
	"SKIP_ENV_VALIDATION"
);
process.env.SKIP_ENV_VALIDATION = "1";

const NOW = new Date("2026-10-15T15:00:00.000Z");
const PERIOD_END = "2026-11-10T00:00:00.000Z";
const NEXT_PERIOD_END = "2026-12-10T00:00:00.000Z";
const USER = "user-1";

const rows: Doc[] = [];
// Runs once, after the handler read the row and before it writes.
let beforeWrite: (() => void) | null = null;

mock.module("@updatenight/db", () => ({
	Subscription: {
		findOne: (filter: Doc) =>
			fakeQuery(() =>
				structuredClone(rows.find((row) => matchesFilter(row, filter)) ?? null)
			),
		findOneAndUpdate: async (
			filter: Doc,
			update: Doc,
			options?: { upsert?: boolean }
		) => {
			await Promise.resolve();
			beforeWrite?.();
			beforeWrite = null;
			const row = rows.find((candidate) => matchesFilter(candidate, filter));
			if (row) {
				const before = structuredClone(row);
				applyUpdate(row, update);
				return before;
			}
			if (options?.upsert) {
				if (rows.some((candidate) => candidate.userId === filter.userId)) {
					throw Object.assign(new Error("E11000 userId"), { code: 11_000 });
				}
				const created: Doc = { userId: filter.userId };
				applyUpdate(created, update, true);
				rows.push(created);
			}
			return null;
		},
	},
	User: { findById: () => fakeQuery(null) },
}));

const { applyVerifiedPolarEvent } = await import("./index.ts");

const quiet = [
	spyOn(console, "warn").mockImplementation(() => undefined),
	spyOn(console, "error").mockImplementation(() => undefined),
];

beforeEach(() => {
	setSystemTime(NOW);
	process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
	process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
	process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
	rows.length = 0;
	beforeWrite = null;
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
	env.restore();
	for (const spy of quiet) {
		spy.mockRestore();
	}
});

const pro = (extra: Doc = {}): Doc => ({
	userId: USER,
	tier: "pro",
	status: "active",
	polarId: "subscription-1",
	currentPeriodEnd: new Date(PERIOD_END),
	expiresAt: null,
	...extra,
});
const lifetime = (extra: Doc = {}): Doc => ({
	userId: USER,
	tier: "lifetime",
	status: "active",
	polarId: "order-lifetime",
	currentPeriodEnd: null,
	expiresAt: null,
	...extra,
});

const subscriptionEvent = (type: string, data: Doc = {}) =>
	applyVerifiedPolarEvent({
		type,
		data: {
			id: "subscription-1",
			status: "active",
			current_period_end: PERIOD_END,
			customer: { external_id: USER },
			product: { id: "pro-monthly-product" },
			...data,
		},
	});
const orderEvent = (type: string, data: Doc = {}) =>
	applyVerifiedPolarEvent({
		type,
		timestamp: NOW.toISOString(),
		data: {
			id: "order-lifetime",
			status: type === "order.refunded" ? "refunded" : "paid",
			customer: { external_id: USER },
			product: { id: "lifetime-product" },
			...data,
		},
	});

const plan = (at: Date = NOW) => tierOfSubscription(rows[0], at.getTime());
// The filter of foundingLifetimeSeats in packages/api/src/lib.
const seatsSold = () =>
	rows.filter((row) =>
		matchesFilter(row, { tier: "lifetime", status: "active" })
	).length;

describe("a canceled or revoked subscription", () => {
	it("keeps the plan until the paid period ends, and not longer", async () => {
		rows.push(pro());

		await subscriptionEvent("subscription.canceled");

		expect(plan()).toBe("pro");
		expect(plan(new Date(Date.parse(PERIOD_END) - 1))).toBe("pro");
		expect(plan(new Date(PERIOD_END))).toBe("free");
	});

	it("stores the period end on a row that has none or an earlier one", async () => {
		for (const currentPeriodEnd of [null, undefined, new Date(NOW)]) {
			rows.length = 0;
			rows.push(pro({ currentPeriodEnd }));

			await subscriptionEvent("subscription.canceled");

			expect(rows[0]?.currentPeriodEnd).toEqual(new Date(PERIOD_END));
			expect(rows[0]?.status).toBe("active");
		}
	});

	it("ends the plan at once when the subscription is over or revoked", async () => {
		for (const [type, status] of [
			["subscription.canceled", "canceled"],
			["subscription.canceled", "unpaid"],
			["subscription.revoked", "canceled"],
			["subscription.revoked", "active"],
		] as const) {
			rows.length = 0;
			rows.push(pro());

			await subscriptionEvent(type, { status });

			expect(plan()).toBe("free");
		}
	});

	it("does not cut a renewed plan short when an old cancel event comes again", async () => {
		rows.push(pro());
		await subscriptionEvent("subscription.canceled");
		await subscriptionEvent("subscription.updated", {
			current_period_end: NEXT_PERIOD_END,
		});

		await subscriptionEvent("subscription.canceled");
		expect(rows[0]?.currentPeriodEnd).toEqual(new Date(NEXT_PERIOD_END));

		// Also after the period that the old event names is over.
		setSystemTime(new Date("2026-11-20T00:00:00.000Z"));
		await subscriptionEvent("subscription.canceled");
		expect(plan(new Date())).toBe("pro");
	});

	it("does not bring back a plan that was revoked", async () => {
		rows.push(pro());
		await subscriptionEvent("subscription.revoked", { status: "canceled" });

		await subscriptionEvent("subscription.canceled");

		expect(plan()).toBe("free");
	});

	it("never touches a Lifetime plan or a newer subscription", async () => {
		for (const stored of [
			lifetime(),
			pro({ polarId: "subscription-2" }),
			// Its period is just over and the renewal is on its way.
			pro({
				polarId: "subscription-2",
				currentPeriodEnd: new Date(NOW.getTime() - 60_000),
			}),
		]) {
			rows.length = 0;
			rows.push(structuredClone(stored));

			await subscriptionEvent("subscription.canceled");
			await subscriptionEvent("subscription.canceled", { status: "canceled" });
			await subscriptionEvent("subscription.revoked", { status: "canceled" });

			expect(rows).toEqual([stored]);
		}
	});

	it("leaves an upgrade to Lifetime that is stored while the old plan ends", async () => {
		rows.push(pro());
		beforeWrite = () => {
			rows[0] = lifetime();
		};

		await subscriptionEvent("subscription.revoked", { status: "canceled" });

		expect(plan()).toBe("lifetime");
	});
});

describe("a refunded order", () => {
	it("ends the Lifetime plan it gave and frees the founding seat", async () => {
		await orderEvent("order.paid");
		expect(plan()).toBe("lifetime");
		expect(seatsSold()).toBe(1);

		await orderEvent("order.refunded");

		expect(plan()).toBe("free");
		expect(seatsSold()).toBe(0);
	});

	it("ends it also when the product id was replaced since", async () => {
		rows.push(lifetime());
		process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product-new-price";

		await orderEvent("order.refunded");

		expect(plan()).toBe("free");
	});

	it("changes nothing after a part refund, without a buyer, or for an order that gave no plan", async () => {
		for (const stored of [lifetime(), pro()]) {
			rows.length = 0;
			rows.push(structuredClone(stored));

			await orderEvent("order.refunded", { status: "partially_refunded" });
			await orderEvent("order.refunded", { status: "paid" });
			await orderEvent("order.refunded", { customer: {} });
			// The payment of one month of Pro: its plan follows the subscription.
			await orderEvent("order.refunded", {
				id: "order-month",
				product: { id: "pro-monthly-product" },
			});

			expect(rows).toEqual([stored]);
		}
	});

	it("adds no row for an account without a plan when a month of Pro is refunded", async () => {
		await orderEvent("order.refunded", {
			id: "order-month",
			product: { id: "pro-monthly-product" },
		});

		expect(rows).toHaveLength(0);
	});

	it("does not give the plan back when its payment event comes again", async () => {
		await orderEvent("order.paid");
		await orderEvent("order.refunded");

		await orderEvent("order.paid");
		await orderEvent("order.refunded");
		await orderEvent("order.paid");

		expect(plan()).toBe("free");
		expect(rows[0]?.refundedOrderIds).toEqual(["order-lifetime"]);
	});

	it("gives no plan when the refund arrives before the payment", async () => {
		await orderEvent("order.refunded");
		await orderEvent("order.paid");

		expect(rows).toHaveLength(1);
		expect(plan()).toBe("free");
		expect(seatsSold()).toBe(0);
	});

	it("gives no plan when the refund is stored while the payment is applied", async () => {
		rows.push(pro());
		beforeWrite = () => {
			applyUpdate(rows[0] as Doc, {
				$addToSet: { refundedOrderIds: "order-lifetime" },
			});
		};

		// The webhook answers an error, so Polar sends the payment again.
		await expect(orderEvent("order.paid")).rejects.toThrow("E11000");
		await orderEvent("order.paid");

		expect(plan()).toBe("pro");
		expect(rows[0]?.polarId).toBe("subscription-1");
	});

	it("leaves a plan that was bought later, with every event of the old order", async () => {
		await orderEvent("order.paid");
		await orderEvent("order.refunded");
		await subscriptionEvent("subscription.created");
		expect(plan()).toBe("pro");

		await orderEvent("order.refunded");
		await orderEvent("order.paid");
		expect(plan()).toBe("pro");
		expect(rows[0]?.polarId).toBe("subscription-1");

		// A renewal still extends it.
		await subscriptionEvent("subscription.updated", {
			current_period_end: NEXT_PERIOD_END,
		});
		expect(rows[0]?.currentPeriodEnd).toEqual(new Date(NEXT_PERIOD_END));
	});

	it("does not stop the same person from buying Lifetime again", async () => {
		await orderEvent("order.paid");
		await orderEvent("order.refunded");

		await orderEvent("order.paid", { id: "order-lifetime-2" });
		await orderEvent("order.refunded");
		await orderEvent("order.paid");

		expect(plan()).toBe("lifetime");
		expect(rows[0]?.polarId).toBe("order-lifetime-2");
		expect(seatsSold()).toBe(1);
	});

	it("leaves the Lifetime plan of another order and of another account", async () => {
		rows.push(lifetime(), lifetime({ userId: "user-2", polarId: "order-2" }));

		await orderEvent("order.refunded", { id: "order-2" });
		expect(seatsSold()).toBe(2);

		await orderEvent("order.refunded");
		expect(seatsSold()).toBe(1);
		expect(rows[1]).toEqual(lifetime({ userId: "user-2", polarId: "order-2" }));
	});

	it("ends a Project Pack the same way", async () => {
		const pack = {
			id: "order-pack",
			metadata: { type: "project-pack" },
			paid_at: NOW.toISOString(),
			product: { id: "project-pack-product" },
		};
		await orderEvent("order.paid", pack);
		expect(plan()).toBe("pro");

		await orderEvent("order.refunded", pack);
		await orderEvent("order.paid", pack);

		expect(plan()).toBe("free");
	});
});
