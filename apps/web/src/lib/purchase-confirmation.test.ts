import { describe, expect, it } from "bun:test";
import {
	getPurchaseConfirmation,
	getSuccessPageState,
} from "./purchase-confirmation.ts";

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

describe("success page state", () => {
	it("confirms the plan when a paid tier is active, with or without checkout_id", () => {
		const active = { status: "active", tier: "lifetime" } as const;
		expect(getSuccessPageState(active, undefined)).toEqual({
			kind: "active",
			tier: "lifetime",
		});
		expect(getSuccessPageState(active, "chk_123")).toEqual({
			kind: "active",
			tier: "lifetime",
		});
	});

	it("waits for the webhook when a checkout_id is present but no paid tier yet", () => {
		expect(getSuccessPageState({ status: "pending" }, "chk_123")).toEqual({
			kind: "confirming",
			refreshHref: "/success?checkout_id=chk_123",
		});
		expect(
			getSuccessPageState({ status: "pending" }, ["chk_1", "chk_2"])
		).toEqual({
			kind: "confirming",
			refreshHref: "/success?checkout_id=chk_1",
		});
	});

	it("encodes the checkout_id in the refresh link", () => {
		expect(getSuccessPageState({ status: "pending" }, 'a&b=c"<x>')).toEqual({
			kind: "confirming",
			refreshHref: "/success?checkout_id=a%26b%3Dc%22%3Cx%3E",
		});
	});

	it("claims no purchase for a Free account without a checkout_id", () => {
		expect(getSuccessPageState({ status: "pending" }, undefined)).toEqual({
			kind: "no-purchase",
		});
		expect(getSuccessPageState({ status: "pending" }, "")).toEqual({
			kind: "no-purchase",
		});
		expect(getSuccessPageState({ status: "pending" }, "   ")).toEqual({
			kind: "no-purchase",
		});
		expect(getSuccessPageState({ status: "pending" }, [])).toEqual({
			kind: "no-purchase",
		});
	});
});
