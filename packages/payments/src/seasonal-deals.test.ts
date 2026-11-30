import { describe, expect, it } from "bun:test";
import {
	activeSeasonalDeal,
	seasonalDealsForYear,
	thanksgivingDay,
} from "./seasonal-deals.ts";

describe("seasonal deal calendar", () => {
	it("finds Thanksgiving as the fourth Thursday of November", () => {
		// Known dates, including 2024 and 2030 where November starts on a
		// Friday and the fourth Friday is a week before Black Friday.
		expect(thanksgivingDay(2024)).toBe(28);
		expect(thanksgivingDay(2025)).toBe(27);
		expect(thanksgivingDay(2026)).toBe(26);
		expect(thanksgivingDay(2027)).toBe(25);
		expect(thanksgivingDay(2028)).toBe(23);
		expect(thanksgivingDay(2029)).toBe(22);
		expect(thanksgivingDay(2030)).toBe(28);
	});

	it("always lands on a Thursday between 22 and 28 November", () => {
		for (let year = 2024; year <= 2100; year += 1) {
			const day = thanksgivingDay(year);
			expect(day).toBeGreaterThanOrEqual(22);
			expect(day).toBeLessThanOrEqual(28);
			expect(new Date(Date.UTC(year, 10, day)).getUTCDay()).toBe(4);
		}
	});

	it("opens BF30 for Friday through Sunday anywhere on earth", () => {
		const [blackFriday] = seasonalDealsForYear(2026);
		expect(blackFriday.code).toBe("BF30");
		expect(blackFriday.percentOff).toBe(30);
		// Friday 27 Nov starts first at UTC+14, Sunday 29 Nov ends last at UTC-12.
		expect(blackFriday.startsAt.toISOString()).toBe("2026-11-26T10:00:00.000Z");
		expect(blackFriday.endsAt.toISOString()).toBe("2026-11-30T12:00:00.000Z");
		expect(blackFriday.lastDay).toBe("2026-11-29");
	});

	it("opens CM30 for the Monday after, anywhere on earth", () => {
		const [, cyberMonday] = seasonalDealsForYear(2026);
		expect(cyberMonday.code).toBe("CM30");
		expect(cyberMonday.percentOff).toBe(30);
		expect(cyberMonday.startsAt.toISOString()).toBe("2026-11-29T10:00:00.000Z");
		expect(cyberMonday.endsAt.toISOString()).toBe("2026-12-01T12:00:00.000Z");
		expect(cyberMonday.lastDay).toBe("2026-11-30");
	});

	it("moves Cyber Monday into December when the calendar says so", () => {
		const [blackFriday, cyberMonday] = seasonalDealsForYear(2024);
		expect(blackFriday.lastDay).toBe("2024-12-01");
		expect(cyberMonday.lastDay).toBe("2024-12-02");
		expect(cyberMonday.startsAt.toISOString()).toBe("2024-12-01T10:00:00.000Z");
		expect(cyberMonday.endsAt.toISOString()).toBe("2024-12-03T12:00:00.000Z");
	});

	it("returns a new window every year without a code change", () => {
		for (let year = 2026; year <= 2060; year += 1) {
			const [blackFriday, cyberMonday] = seasonalDealsForYear(year);
			expect(blackFriday.year).toBe(year);
			expect(new Date(`${blackFriday.lastDay}T00:00:00Z`).getUTCDay()).toBe(0);
			expect(new Date(`${cyberMonday.lastDay}T00:00:00Z`).getUTCDay()).toBe(1);
			expect(blackFriday.startsAt.getTime()).toBeLessThan(
				cyberMonday.startsAt.getTime()
			);
			// No gap: Cyber Monday is redeemable before Black Friday ends.
			expect(cyberMonday.startsAt.getTime()).toBeLessThan(
				blackFriday.endsAt.getTime()
			);
		}
	});
});

describe("active seasonal deal", () => {
	const at = (iso: string) => activeSeasonalDeal(new Date(iso));

	it("is off before Black Friday and after Cyber Monday", () => {
		expect(at("2026-07-04T12:00:00Z")).toBeNull();
		expect(at("2026-11-26T09:59:59Z")).toBeNull();
		expect(at("2026-12-01T12:00:00Z")).toBeNull();
		expect(at("2026-12-25T00:00:00Z")).toBeNull();
		expect(at("2027-01-01T00:00:00Z")).toBeNull();
	});

	it("shows Black Friday from its first minute until Monday 00:00 UTC", () => {
		expect(at("2026-11-26T10:00:00Z")?.code).toBe("BF30");
		expect(at("2026-11-27T15:00:00Z")?.code).toBe("BF30");
		expect(at("2026-11-29T23:59:59Z")?.code).toBe("BF30");
	});

	it("shows Cyber Monday from Monday 00:00 UTC until its last minute", () => {
		expect(at("2026-11-30T00:00:00Z")?.code).toBe("CM30");
		expect(at("2026-12-01T11:59:59Z")?.code).toBe("CM30");
	});

	it("only ever shows a deal while Polar accepts its code", () => {
		const start = Date.UTC(2027, 10, 20);
		const end = Date.UTC(2027, 11, 5);
		for (let time = start; time < end; time += 30 * 60 * 1000) {
			const deal = activeSeasonalDeal(new Date(time));
			if (deal) {
				expect(time).toBeGreaterThanOrEqual(deal.startsAt.getTime());
				expect(time).toBeLessThan(deal.endsAt.getTime());
			}
		}
	});
});
