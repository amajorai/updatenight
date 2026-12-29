import { describe, expect, test } from "bun:test";
import {
	effectiveCadences,
	resubscribed,
	sendingStopped,
	subscriptionNote,
} from "./subscription-status";

describe("effectiveCadences", () => {
	test("an address that gets nothing shows both switches off", () => {
		expect(effectiveCadences(null)).toEqual({ weekly: false, daily: false });
		for (const status of ["unsubscribed", "bounced", "complained"] as const) {
			expect(effectiveCadences({ status, weekly: true, daily: true })).toEqual({
				weekly: false,
				daily: false,
			});
		}
	});

	test("an active or pending address shows what it chose", () => {
		expect(
			effectiveCadences({ status: "active", weekly: true, daily: false })
		).toEqual({ weekly: true, daily: false });
		expect(
			effectiveCadences({ status: "pending", weekly: false, daily: true })
		).toEqual({ weekly: false, daily: true });
	});

	test("For You is there only when the server offers it", () => {
		const choice = { weekly: true, daily: false, forYou: true };
		expect(effectiveCadences({ status: "active", ...choice })).toEqual(choice);
		expect(effectiveCadences({ status: "unsubscribed", ...choice })).toEqual({
			weekly: false,
			daily: false,
			forYou: false,
		});
	});
});

describe("status lines", () => {
	test("only an active address has no note", () => {
		expect(subscriptionNote({ status: "active" })).toBeNull();
		expect(subscriptionNote({ status: "unsubscribed" })).toContain(
			"subscribe again"
		);
		expect(subscriptionNote({ status: "pending" })).toContain("not confirmed");
	});

	test("bounced and complained addresses are stopped", () => {
		expect(sendingStopped("bounced")).toBe(true);
		expect(sendingStopped("complained")).toBe(true);
		expect(sendingStopped("unsubscribed")).toBe(false);
	});

	test("a save brings an unsubscribed reader back only when the status moved", () => {
		expect(resubscribed("unsubscribed", "active")).toBe(true);
		expect(resubscribed("unsubscribed", "pending")).toBe(true);
		expect(resubscribed("unsubscribed", "unsubscribed")).toBe(false);
		expect(resubscribed(null, "pending")).toBe(false);
		expect(resubscribed("active", "active")).toBe(false);
	});
});
