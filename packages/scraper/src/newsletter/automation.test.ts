import { describe, expect, it } from "bun:test";
import {
	deliveryBlockers,
	NO_TOKEN_SECRET,
	newsletterAutomation,
	nextSendTimes,
	PUBLIC_SWITCH_OFF,
	SEND_SWITCH_OFF,
	sendBlockers,
} from "./automation.ts";

const SECRET = "automation-test-secret-0123456789abcdefgh";
const OPEN = {
	NODE_ENV: "test",
	NEWSLETTER_ENABLED: "true",
	NEWSLETTER_SEND_ENABLED: "true",
	NEWSLETTER_PUBLIC_ENABLED: "true",
	NEWSLETTER_TOKEN_SECRET: SECRET,
	NEWSLETTER_USESEND_API_KEY: "us_test",
};

describe("sendBlockers", () => {
	it("is empty when both switches, the provider and the secret are set", () => {
		expect(sendBlockers(OPEN)).toEqual([]);
	});

	it("names every missing piece in plain words", () => {
		expect(sendBlockers({ NODE_ENV: "test" })).toEqual([
			SEND_SWITCH_OFF,
			PUBLIC_SWITCH_OFF,
			"NEWSLETTER_USESEND_API_KEY is not set",
			NO_TOKEN_SECRET,
		]);
	});

	it("names a wrong setting instead of guessing", () => {
		expect(sendBlockers({ ...OPEN, NEWSLETTER_WEEKLY_HOUR: "25" })).toEqual([
			SEND_SWITCH_OFF,
			"NEWSLETTER_WEEKLY_HOUR must be a whole number from 0 to 23",
		]);
	});

	it("lets a test send through without the send switch", () => {
		expect(
			deliveryBlockers({ ...OPEN, NEWSLETTER_SEND_ENABLED: "false" })
		).toEqual([]);
		expect(sendBlockers({ ...OPEN, NEWSLETTER_SEND_ENABLED: "false" })).toEqual(
			[SEND_SWITCH_OFF]
		);
	});
});

describe("newsletterAutomation", () => {
	it("reports the settings and what blocks the send", () => {
		expect(
			newsletterAutomation({
				...OPEN,
				NEWSLETTER_WEEKLY_DAY: "5",
				NEWSLETTER_DAILY_HOUR: "7",
			})
		).toEqual({
			enabled: true,
			from: "Update Night <hello@updatenight.com>",
			timezone: "Asia/Singapore",
			weeklyDay: 5,
			weeklyHour: 10,
			dailyHour: 7,
			publicEnabled: true,
			sendBlockedBy: [],
		});
	});

	it("still answers with wrong settings, and says what is wrong", () => {
		const automation = newsletterAutomation({
			NEWSLETTER_TIMEZONE: "Mars/Base",
		});
		expect(automation.enabled).toBe(false);
		expect(automation.timezone).toBe("Asia/Singapore");
		expect(automation.sendBlockedBy).toContain(
			"NEWSLETTER_TIMEZONE must be a time zone name such as Asia/Singapore"
		);
	});
});

describe("nextSendTimes", () => {
	it("gives the next Saturday 10:00 and the next 20:00 in Singapore", () => {
		// Saturday 5 Dec 2026, 21:30 in Singapore: both sends of today passed.
		const now = new Date("2026-12-05T13:30:00.000Z");
		expect(nextSendTimes(now, { NODE_ENV: "test" })).toEqual({
			weekly: "2026-12-12T02:00:00.000Z",
			daily: "2026-12-06T12:00:00.000Z",
		});
	});
});
