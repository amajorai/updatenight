import { describe, expect, test } from "bun:test";
import type {
	SubscriberPreferences,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import type { NewsletterResult } from "@/src/lib/newsletter";
import {
	addressLabel,
	afterLeaving,
	type LeaveState,
	leaveStateOf,
} from "./leave-state";

const EMAIL = "r***@example.com";

function settings(
	status: SubscriberStatus
): NewsletterResult<SubscriberPreferences> {
	return {
		ok: true,
		data: {
			email: EMAIL,
			status,
			weekly: true,
			daily: false,
			dailyAvailable: false,
		},
	};
}

function at(
	step: LeaveState["step"],
	status: SubscriberStatus | null
): LeaveState {
	return { email: EMAIL, status, step };
}

describe("leaveStateOf", () => {
	test("a confirmed reader is asked to unsubscribe", () => {
		expect(
			leaveStateOf({ email: EMAIL, unsubscribed: false }, settings("active"))
		).toEqual(at("ask", "active"));
	});

	test("an address that is not confirmed is asked for its no", () => {
		expect(
			leaveStateOf({ email: EMAIL, unsubscribed: false }, settings("pending"))
		).toEqual(at("ask-unconfirmed", "pending"));
	});

	test("a link that is unsubscribed already says so", () => {
		expect(
			leaveStateOf(
				{ email: EMAIL, unsubscribed: true },
				settings("unsubscribed")
			)
		).toEqual(at("left-before", "unsubscribed"));
	});

	test("an address we stopped sending to is not offered a way back", () => {
		for (const status of ["bounced", "complained"] as const) {
			expect(
				leaveStateOf({ email: EMAIL, unsubscribed: true }, settings(status))
			).toEqual(at("stopped", status));
		}
	});

	test("settings that cannot be read show the plain unsubscribe", () => {
		expect(
			leaveStateOf(
				{ email: EMAIL, unsubscribed: false },
				{ ok: false, reason: "unavailable" }
			)
		).toEqual(at("ask", null));
		expect(
			leaveStateOf(
				{ email: EMAIL, unsubscribed: true },
				{ ok: false, reason: "rate-limited" }
			)
		).toEqual(at("left-before", null));
	});

	test("a link with nothing stored says so, with no settings to open", () => {
		expect(
			leaveStateOf(
				{ email: "", unsubscribed: true },
				{ ok: false, reason: "invalid" }
			)
		).toEqual({ email: "", status: null, step: "not-on-list" });
	});
});

describe("afterLeaving", () => {
	test("a confirmed reader has left", () => {
		expect(afterLeaving(at("ask", "active"))).toEqual(at("left", "active"));
	});

	test("an unconfirmed address has refused, which the signup form cannot undo", () => {
		expect(afterLeaving(at("ask-unconfirmed", "pending"))).toEqual(
			at("refused", "pending")
		);
	});

	test("a step after the button stays as it is", () => {
		const steps = [
			"left",
			"refused",
			"left-before",
			"stopped",
			"not-on-list",
		] as const;
		for (const step of steps) {
			expect(afterLeaving(at(step, null))).toEqual(at(step, null));
		}
	});
});

describe("addressLabel", () => {
	test("names the masked address, or the address without one", () => {
		expect(addressLabel(EMAIL)).toBe(EMAIL);
		expect(addressLabel("")).toBe("this address");
	});
});
