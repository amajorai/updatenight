import { describe, expect, it } from "bun:test";
import {
	HEALTH_MIN_SENT,
	healthHaltReason,
	mayRestartHalted,
	retryDelayMs,
	sendIntervalMs,
} from "./send-rules.ts";

describe("healthHaltReason", () => {
	it("waits for the first 200 emails", () => {
		expect(
			healthHaltReason({
				sent: HEALTH_MIN_SENT - 1,
				bounced: 100,
				complained: 100,
			})
		).toBeNull();
	});

	it("stops above 5 percent bounces, not at 5", () => {
		expect(
			healthHaltReason({ sent: 200, bounced: 10, complained: 0 })
		).toBeNull();
		expect(healthHaltReason({ sent: 200, bounced: 11, complained: 0 })).toBe(
			"Bounces passed 5 percent of the emails sent (11 of 200, 5.5 percent)"
		);
	});

	it("stops above 0.3 percent complaints", () => {
		expect(
			healthHaltReason({ sent: 1000, bounced: 0, complained: 3 })
		).toBeNull();
		expect(
			healthHaltReason({ sent: 1000, bounced: 0, complained: 4 })
		).toStartWith("Spam complaints passed 0.3 percent");
	});
});

describe("mayRestartHalted", () => {
	it("refuses a stop for the list's health", () => {
		const bounces = healthHaltReason({ sent: 200, bounced: 50, complained: 0 });
		const complaints = healthHaltReason({
			sent: 200,
			bounced: 0,
			complained: 5,
		});
		expect(mayRestartHalted(bounces)).toBe(false);
		expect(mayRestartHalted(complaints)).toBe(false);
	});

	it("allows a stop by an admin or by the provider key", () => {
		expect(mayRestartHalted("stopped by an admin")).toBe(true);
		expect(
			mayRestartHalted(
				"The email provider refused the key or the sending domain"
			)
		).toBe(true);
		expect(mayRestartHalted(null)).toBe(true);
	});
});

describe("timing", () => {
	it("spaces handovers by the rate", () => {
		expect(sendIntervalMs(1)).toBe(1000);
		expect(sendIntervalMs(2)).toBe(500);
		expect(sendIntervalMs(3)).toBe(334);
		expect(sendIntervalMs(0)).toBe(1000);
	});

	it("waits longer after each failure, up to a minute", () => {
		expect([1, 2, 3, 4, 5, 6].map(retryDelayMs)).toEqual([
			5000, 10_000, 20_000, 40_000, 60_000, 60_000,
		]);
	});
});
