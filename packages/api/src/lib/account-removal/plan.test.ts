import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// The plan of an account that is being deleted: one that renews ends, one
// that cannot be ended keeps the account, and one bought once is no reason.

const plans = memoryModel([]);
const cancelSubscription = mock((_userId: string) => Promise.resolve());

mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	Subscription: plans,
}));
mock.module("@updatenight/payments", () => ({ cancelSubscription }));

const { endPlan, planAtRemoval } = await import("./plan.ts");

const PRO = { polarId: "polar-1", status: "active", tier: "pro" };

beforeEach(() => {
	plans.rows.length = 0;
	plans.rows.push(
		{ _id: "p1", userId: "ada", ...PRO },
		{ _id: "p2", userId: "bob", ...PRO }
	);
	cancelSubscription.mockReset();
	cancelSubscription.mockImplementation(() => Promise.resolve());
});

function named(name: string) {
	return Object.assign(new Error("of Polar"), { name });
}

describe("what a plan asks for", () => {
	it("ends one that renews", () => {
		expect(planAtRemoval(PRO)).toBe("end");
	});

	it("stops at one with an overdue payment", () => {
		expect(planAtRemoval({ ...PRO, status: "past_due" })).toBe("overdue");
	});

	it("is nothing without a plan that charges again", () => {
		for (const plan of [
			null,
			{ status: "active", tier: "free" },
			{ ...PRO, tier: "lifetime" },
			{ ...PRO, expiresAt: new Date("2100-01-01T00:00:00Z") },
			{ ...PRO, polarId: null },
			{ ...PRO, status: "canceled" },
		]) {
			expect(planAtRemoval(plan)).toBe("nothing");
		}
	});
});

describe("ending the plan", () => {
	it("ends the plan of that person only, and keeps the record", async () => {
		await endPlan("ada");
		expect(cancelSubscription.mock.calls).toEqual([["ada"]]);
		expect(plans.rows).toHaveLength(2);
	});

	it("asks for nothing when there is no plan or it was bought once", async () => {
		await endPlan("cleo");
		Object.assign(plans.rows[0] ?? {}, { tier: "lifetime" });
		await endPlan("ada");
		expect(cancelSubscription).not.toHaveBeenCalled();
	});

	it("goes on when an earlier try ended it already", async () => {
		cancelSubscription.mockImplementation(() =>
			Promise.reject(named("AlreadyCanceledSubscription"))
		);
		expect(await endPlan("ada")).toBeUndefined();
	});

	it("keeps the account when the plan could not be ended", async () => {
		cancelSubscription.mockImplementation(() =>
			Promise.reject(named("ConnectionError"))
		);
		await expect(endPlan("ada")).rejects.toMatchObject({
			message: expect.stringContaining("could not be ended"),
			name: "AccountKeptError",
			status: 409,
		});
	});

	it("keeps the account while a payment is overdue, and asks Polar nothing", async () => {
		Object.assign(plans.rows[0] ?? {}, { status: "past_due" });
		await expect(endPlan("ada")).rejects.toThrow("overdue");
		expect(cancelSubscription).not.toHaveBeenCalled();
	});
});
