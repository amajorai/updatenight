import { describe, expect, test } from "bun:test";
import type {
	SubscriberPreferences,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import type { MyNewsletter } from "@/src/lib/newsletter";
import {
	accountChoice,
	MANAGE_HREF,
	memberDigestView,
	signupRoute,
	subscribedText,
} from "./member-signup";

function me(
	preferences: Partial<SubscriberPreferences> | null,
	dailyAvailable = false
): MyNewsletter {
	return {
		dailyAvailable,
		preferences: preferences
			? {
					email: "a***@example.com",
					status: "active",
					weekly: true,
					daily: false,
					dailyAvailable,
					...preferences,
				}
			: null,
	};
}

const VERIFIED = { email: "ada@example.com", verified: true };
const UNVERIFIED = { email: "ada@example.com", verified: false };

describe("memberDigestView", () => {
	test("a member not on the list gets the field", () => {
		expect(memberDigestView(me(null), true)).toEqual({ kind: "form" });
		expect(memberDigestView(null, true)).toEqual({ kind: "form" });
		expect(memberDigestView(undefined, false)).toEqual({ kind: "form" });
	});

	test("a member who gets a digest sees it instead of the field", () => {
		expect(memberDigestView(me({ weekly: true }), true)).toEqual({
			kind: "subscribed",
			weekly: true,
			daily: false,
		});
		expect(
			memberDigestView(me({ weekly: false, daily: true }, true), false)
		).toEqual({ kind: "subscribed", weekly: false, daily: true });
	});

	test("unsubscribed, or active with both digests off, gets the field back", () => {
		expect(memberDigestView(me({ status: "unsubscribed" }), true)).toEqual({
			kind: "form",
		});
		expect(memberDigestView(me({ weekly: false, daily: false }), true)).toEqual(
			{ kind: "form" }
		);
	});

	test("a pending address: the verified owner confirms with the field, others wait", () => {
		expect(memberDigestView(me({ status: "pending" }), true)).toEqual({
			kind: "form",
		});
		expect(memberDigestView(me({ status: "pending" }), false)).toEqual({
			kind: "pending",
		});
	});

	test("an address we stopped sending to says so, never offers the field", () => {
		for (const status of ["bounced", "complained"] as SubscriberStatus[]) {
			expect(memberDigestView(me({ status }), true)).toEqual({
				kind: "stopped",
				status,
			});
		}
	});
});

describe("signupRoute", () => {
	test("the account's own verified address signs up in one click", () => {
		expect(signupRoute("ada@example.com", VERIFIED)).toBe("account");
		expect(signupRoute("  ADA@Example.com ", VERIFIED)).toBe("account");
	});

	test("another address gets the confirmation email", () => {
		expect(signupRoute("ada@work.example", VERIFIED)).toBe("form");
	});

	test("an own address that is not verified asks through the member settings", () => {
		// The server mails the confirmation email even to a reader who joined
		// signed out; the public form mails no active reader.
		expect(signupRoute("ada@example.com", UNVERIFIED)).toBe("account");
		expect(signupRoute("ada@work.example", UNVERIFIED)).toBe("form");
	});

	test("a visitor goes through the form", () => {
		expect(signupRoute("ada@example.com", null)).toBe("form");
	});
});

describe("accountChoice", () => {
	test("asks for the weekly digest", () => {
		expect(accountChoice(me(null))).toEqual({ weekly: true, daily: false });
		expect(accountChoice(null)).toEqual({ weekly: true, daily: false });
	});

	test("keeps a stored daily digest while the plan includes it", () => {
		expect(
			accountChoice(me({ status: "unsubscribed", daily: true }, true))
		).toEqual({ weekly: true, daily: true });
		expect(
			accountChoice(me({ status: "unsubscribed", daily: true }, false))
		).toEqual({ weekly: true, daily: false });
	});
});

describe("the member's lines", () => {
	test("say which digest the member gets", () => {
		expect(subscribedText({ weekly: true, daily: false })).toBe(
			"You get the weekly digest"
		);
		expect(subscribedText({ weekly: false, daily: true })).toBe(
			"You get the daily digest"
		);
		expect(subscribedText({ weekly: true, daily: true })).toBe(
			"You get the weekly and daily digest"
		);
		expect(subscribedText({ weekly: false, daily: false, forYou: true })).toBe(
			"You get the For You digest"
		);
		expect(subscribedText({ weekly: true, daily: true, forYou: true })).toBe(
			"You get the weekly, daily and For You digest"
		);
	});

	test("Manage opens the Email section of the account page", () => {
		expect(MANAGE_HREF).toBe("/account#account-email");
	});
});
