import { describe, expect, it } from "bun:test";
import {
	blackFridaySeason,
	type CalendarCampaign,
	dealsCalendar,
	takesProposals,
	twelveTwelveSeason,
	upcomingSeasons,
} from "./deals-seasons.ts";

const NEW_YEAR = new Date("2026-12-30T00:00:00.000Z");

function campaign(extra: Partial<CalendarCampaign> = {}): CalendarCampaign {
	return {
		slug: "bfcm-2027",
		name: "Black Friday week",
		startsAt: new Date("2027-11-22T00:00:00.000Z"),
		endsAt: new Date("2027-11-30T08:00:00.000Z"),
		inviteAt: new Date("2027-10-01T00:00:00.000Z"),
		countries: ["WW"],
		kinds: ["software"],
		status: "upcoming",
		...extra,
	};
}

describe("season dates", () => {
	it("puts Black Friday on the day after the fourth Thursday of November", () => {
		const starts = [2025, 2026, 2027, 2028, 2029, 2030].map((year) =>
			blackFridaySeason(year).startsAt.toISOString().slice(0, 10)
		);
		expect(starts).toEqual([
			"2025-11-28",
			"2026-11-27",
			"2027-11-26",
			"2028-11-24",
			"2029-11-23",
			"2030-11-29",
		]);
	});

	it("ends after Cyber Monday in US Pacific time, also in December", () => {
		const season = blackFridaySeason(2030);
		expect(season.endsAt.toISOString()).toBe("2030-12-03T08:00:00.000Z");
		expect(season.description).toContain(
			"from Friday 29 November to Monday 2 December 2030"
		);
	});

	it("runs 12.12 for the whole day in Singapore", () => {
		const season = twelveTwelveSeason(2027);
		expect(season.startsAt.toISOString()).toBe("2027-12-11T16:00:00.000Z");
		expect(season.endsAt.toISOString()).toBe("2027-12-12T16:00:00.000Z");
	});
});

describe("upcomingSeasons", () => {
	it("goes to next year once a season has started", () => {
		expect(upcomingSeasons(NEW_YEAR).map((season) => season.slug)).toEqual([
			"bfcm-2027",
			"12-12-2027",
		]);
		expect(
			upcomingSeasons(new Date("2027-11-27T00:00:00.000Z")).map(
				(season) => season.slug
			)
		).toEqual(["12-12-2027", "bfcm-2028"]);
	});
});

describe("dealsCalendar", () => {
	it("shows the coming seasons with their opening date and no campaign", () => {
		const calendar = dealsCalendar([], NEW_YEAR);
		expect(calendar.map((season) => season.slug)).toEqual([
			"bfcm-2027",
			"12-12-2027",
		]);
		expect(calendar[0]?.submissionsOpenAt.toISOString()).toBe(
			"2027-10-27T00:00:00.000Z"
		);
		expect(calendar.some((season) => season.page)).toBe(false);
		expect(calendar.some((season) => season.takesProposals)).toBe(false);
	});

	it("shows a stored campaign instead of the season with its slug", () => {
		const calendar = dealsCalendar([campaign()], NEW_YEAR);
		expect(calendar.map((season) => season.name)).toEqual([
			"Black Friday week",
			"12.12 2027",
		]);
		expect(calendar[0]?.page).toBe(true);
		expect(calendar[0]?.submissionsOpenAt.toISOString()).toBe(
			"2027-10-01T00:00:00.000Z"
		);
	});

	it("leaves out a season an admin closed and a campaign that is over", () => {
		const calendar = dealsCalendar(
			[
				campaign({ status: "closed" }),
				campaign({
					slug: "summer-2026",
					status: "open",
					endsAt: new Date("2026-07-01T00:00:00.000Z"),
				}),
			],
			NEW_YEAR
		);
		expect(calendar.map((season) => season.slug)).toEqual(["12-12-2027"]);
	});
});

describe("takesProposals", () => {
	it("opens at the invite time, or when an admin opens the campaign", () => {
		expect(takesProposals(campaign(), NEW_YEAR)).toBe(false);
		expect(takesProposals(campaign({ status: "open" }), NEW_YEAR)).toBe(true);
		expect(
			takesProposals(campaign(), new Date("2027-10-01T00:00:00.000Z"))
		).toBe(true);
	});

	it("stops when the campaign is closed or over", () => {
		const during = new Date("2027-11-23T00:00:00.000Z");
		expect(takesProposals(campaign({ status: "closed" }), during)).toBe(false);
		expect(
			takesProposals(
				campaign({ status: "open" }),
				new Date("2027-11-30T08:00:00.000Z")
			)
		).toBe(false);
	});
});
