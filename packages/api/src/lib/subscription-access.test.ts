import { describe, expect, it } from "bun:test";
import { isSubscriptionCurrentlyActive } from "./subscription-access.ts";

describe("subscription expiry", () => {
	it("keeps an active plan with no fixed expiry", () => {
		expect(isSubscriptionCurrentlyActive({ status: "active" }, 100)).toBe(true);
	});

	it("keeps access until the exact expiry instant", () => {
		expect(
			isSubscriptionCurrentlyActive(
				{ status: "active", expiresAt: new Date(101) },
				100
			)
		).toBe(true);
	});

	it("expires access at the stored deadline", () => {
		expect(
			isSubscriptionCurrentlyActive(
				{ status: "active", expiresAt: new Date(100) },
				100
			)
		).toBe(false);
	});

	it("fails closed when a stored deadline is invalid", () => {
		expect(
			isSubscriptionCurrentlyActive(
				{ status: "active", currentPeriodEnd: "invalid" },
				100
			)
		).toBe(false);
	});
});
