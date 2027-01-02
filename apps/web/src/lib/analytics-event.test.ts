import { describe, expect, test } from "bun:test";
import { type AnalyticsTarget, sendAnalyticsEvent } from "./analytics-event";

describe("an event for the analytics", () => {
	test("goes to the script once it is there", () => {
		const sent: unknown[][] = [];
		const target: AnalyticsTarget = {
			plausible: (...event) => {
				sent.push(event);
			},
		};
		sendAnalyticsEvent(target, "/signup", "Sign-up started", {
			method: "email",
		});
		sendAnalyticsEvent(target, "/onboarding", "Sign-up finished");
		expect(sent).toEqual([
			["Sign-up started", { props: { method: "email" } }],
			["Sign-up finished", undefined],
		]);
	});

	test("waits where the script looks for it while the script loads", () => {
		const target: AnalyticsTarget = {};
		sendAnalyticsEvent(target, "/signup", "Sign-up started", {
			method: "github",
		});
		sendAnalyticsEvent(target, "/", "First action", { action: "follow" });

		// The script sends each of these when it starts.
		expect(target.plausible?.q).toEqual([
			["Sign-up started", { props: { method: "github" } }],
			["First action", { props: { action: "follow" } }],
		]);
	});

	test("is dropped on a page whose address holds a reader's token", () => {
		const target: AnalyticsTarget = {};
		sendAnalyticsEvent(target, "/newsletter/confirm", "First action");
		expect(target.plausible).toBeUndefined();
	});
});
