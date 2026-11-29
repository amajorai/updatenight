import { describe, expect, it } from "bun:test";
import { DEFAULT_DEAL_INVITE_CONFIG } from "./config.ts";
import { dailyCap, remainingToday, stopReason, utcDayStart } from "./limits.ts";

const config = DEFAULT_DEAL_INVITE_CONFIG;

describe("dailyCap", () => {
	const first = new Date("2026-11-12T23:30:00.000Z");

	it("is the ramp cap before any email and through day 7", () => {
		expect(dailyCap(config, null, new Date("2026-11-12T01:00:00.000Z"))).toBe(
			50
		);
		expect(dailyCap(config, first, first)).toBe(50);
		// Day 7 (index 6) is the UTC day 18 Nov.
		expect(dailyCap(config, first, new Date("2026-11-18T23:59:59.000Z"))).toBe(
			50
		);
	});

	it("is the full cap from the 8th UTC day", () => {
		expect(dailyCap(config, first, new Date("2026-11-19T00:00:00.000Z"))).toBe(
			200
		);
		expect(dailyCap(config, first, new Date("2026-12-05T09:00:00.000Z"))).toBe(
			200
		);
	});

	it("follows the config", () => {
		const custom = { ...config, rampDays: 2, rampDailyCap: 5, fullDailyCap: 9 };
		expect(dailyCap(custom, first, new Date("2026-11-13T12:00:00.000Z"))).toBe(
			5
		);
		expect(dailyCap(custom, first, new Date("2026-11-14T00:00:00.000Z"))).toBe(
			9
		);
	});
});

describe("utcDayStart and remainingToday", () => {
	it("cuts at UTC midnight, not Singapore midnight", () => {
		expect(
			utcDayStart(new Date("2026-11-29T23:59:59.999Z")).toISOString()
		).toBe("2026-11-29T00:00:00.000Z");
		expect(
			utcDayStart(new Date("2026-11-30T00:00:00.000Z")).toISOString()
		).toBe("2026-11-30T00:00:00.000Z");
	});

	it("never goes below zero", () => {
		expect(remainingToday(50, 20)).toBe(30);
		expect(remainingToday(50, 50)).toBe(0);
		expect(remainingToday(50, 80)).toBe(0);
	});
});

describe("stopReason", () => {
	it("does not judge below the minimum sample", () => {
		expect(stopReason(config, { sent: 19, bounced: 19, complained: 19 })).toBe(
			null
		);
	});

	it("allows a bounce rate of exactly 5% and stops above it", () => {
		expect(stopReason(config, { sent: 20, bounced: 1, complained: 0 })).toBe(
			null
		);
		expect(stopReason(config, { sent: 20, bounced: 2, complained: 0 })).toBe(
			"bounce rate 10% (2 of 20) passed 5%"
		);
	});

	it("stops on a complaint rate above 0.1%", () => {
		expect(
			stopReason(config, { sent: 1000, bounced: 0, complained: 1 })
		).toBeNull();
		expect(stopReason(config, { sent: 1000, bounced: 0, complained: 2 })).toBe(
			"complaint rate 0.2% (2 of 1000) passed 0.1%"
		);
		// One complaint in 20 is far above 0.1%.
		expect(stopReason(config, { sent: 20, bounced: 0, complained: 1 })).toBe(
			"complaint rate 5% (1 of 20) passed 0.1%"
		);
	});
});
