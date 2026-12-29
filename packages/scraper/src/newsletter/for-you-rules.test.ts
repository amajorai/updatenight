import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import { FOR_YOU_SWITCH_OFF, forYouEnabled } from "./for-you-switch.ts";
import { issuePageUrl } from "./links.ts";
import { dailyIncluded, mayReceive } from "./recipients.ts";
import { DAY_MS, nextPeriod } from "./schedule.ts";
import { NOW, SETTINGS } from "./send-store.fixtures.ts";
import { tickKinds } from "./tick.ts";

const SITE = "https://app.example.com";

describe("editions that are off by default", () => {
	it("makes neither the daily nor For You until somebody turns them on", () => {
		expect(DAILY_DIGEST_SOLD).toBe(false);
		expect(tickKinds()).toEqual(["weekly"]);
		expect(dailyIncluded("pro")).toBe(false);
	});

	it("turns For You on only for the exact word true", () => {
		for (const value of [undefined, "", "false", "1", "yes", "TRUE"]) {
			expect(forYouEnabled({ NEWSLETTER_FOR_YOU_ENABLED: value })).toBe(false);
		}
		expect(forYouEnabled({ NEWSLETTER_FOR_YOU_ENABLED: "true" })).toBe(true);
		expect(FOR_YOU_SWITCH_OFF).toContain("NEWSLETTER_FOR_YOU_ENABLED");
	});
});

describe("who gets For You", () => {
	const reader = {
		status: "active" as const,
		weekly: false,
		daily: false,
		userId: "u",
	};

	it("needs the member's own choice, an account and a place on the list", () => {
		expect(mayReceive(reader, "for-you", false)).toBe(false);
		const on = { ...reader, forYou: true };
		expect(mayReceive(on, "for-you", false)).toBe(true);
		expect(mayReceive({ ...on, userId: null }, "for-you", true)).toBe(false);
		expect(mayReceive({ ...on, status: "unsubscribed" }, "for-you", true)).toBe(
			false
		);
	});
});

describe("the For You issue", () => {
	it("goes out four days after the weekly, at the same hour", () => {
		const weekly = nextPeriod("weekly", SETTINGS, NOW);
		const forYou = nextPeriod("for-you", SETTINGS, weekly.scheduledAt);
		expect(forYou.scheduledAt.getTime() - weekly.scheduledAt.getTime()).toBe(
			4 * DAY_MS
		);
		expect(forYou.slug).toBe(`for-you-${forYou.periodKey}`);
	});

	it("has no public page", () => {
		expect(issuePageUrl(SITE, "for-you-2026-12-09")).toBe("");
		expect(issuePageUrl(SITE, "weekly-2026-12-05")).toBe(
			`${SITE}/newsletter/weekly-2026-12-05`
		);
	});
});
