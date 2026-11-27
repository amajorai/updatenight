import { describe, expect, it } from "bun:test";
import { type SeasonalOffer, seasonalDealCopy } from "./seasonal-deal.ts";

const blackFriday: SeasonalOffer = {
	code: "BF30",
	name: "Black Friday",
	percentOff: 30,
	startsAt: "2026-11-26T10:00:00.000Z",
	endsAt: "2026-11-30T12:00:00.000Z",
	lastDay: "2026-11-29",
	lifetime: true,
	firstMonth: true,
};

describe("seasonal deal banner copy", () => {
	it("shows nothing when no deal runs", () => {
		expect(seasonalDealCopy(null, "members")).toBeNull();
		expect(seasonalDealCopy(null, "sponsors")).toBeNull();
	});

	it("tells members about Lifetime and the first month of a plan", () => {
		expect(seasonalDealCopy(blackFriday, "members")).toEqual({
			title: "Black Friday: 30% off",
			offer: "30% off Lifetime, and 30% off the first month of a monthly plan.",
			code: "BF30",
			lastDay: "29 November",
		});
	});

	it("tells sponsors about the first month only", () => {
		const copy = seasonalDealCopy(
			{
				...blackFriday,
				code: "CM30",
				name: "Cyber Monday",
				lastDay: "2026-11-30",
			},
			"sponsors"
		);
		expect(copy).toEqual({
			title: "Cyber Monday: 30% off",
			offer:
				"30% off the first month of a monthly sponsorship, and 30% off a 30 day Spotlight.",
			code: "CM30",
			lastDay: "30 November",
		});
	});

	it("only names what this server sells", () => {
		expect(
			seasonalDealCopy({ ...blackFriday, firstMonth: false }, "members")?.offer
		).toBe("30% off Lifetime.");
		expect(
			seasonalDealCopy({ ...blackFriday, lifetime: false }, "members")?.offer
		).toBe("30% off the first month of a monthly plan.");
		expect(
			seasonalDealCopy({ ...blackFriday, firstMonth: false }, "sponsors")
		).toBeNull();
	});

	it("shows a December end date and drops a broken date", () => {
		expect(
			seasonalDealCopy({ ...blackFriday, lastDay: "2024-12-02" }, "members")
				?.lastDay
		).toBe("2 December");
		expect(
			seasonalDealCopy({ ...blackFriday, lastDay: "soon" }, "members")
		).toBeNull();
	});
});
