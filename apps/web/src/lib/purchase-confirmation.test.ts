import { describe, expect, it } from "bun:test";
import { getPurchaseConfirmation } from "./purchase-confirmation.ts";

describe("checkout return status", () => {
	it("shows a plan only after the subscription is active", () => {
		expect(
			getPurchaseConfirmation({ status: "active", tier: "project-pack" })
		).toEqual({ status: "active", tier: "project-pack" });
	});

	it("does not report a paid plan when lookup is missing or inactive", () => {
		expect(getPurchaseConfirmation(null)).toEqual({ status: "pending" });
		expect(
			getPurchaseConfirmation({ status: "canceled", tier: "pro" })
		).toEqual({ status: "pending" });
		expect(getPurchaseConfirmation({ status: "active", tier: "free" })).toEqual(
			{ status: "pending" }
		);
	});
});
