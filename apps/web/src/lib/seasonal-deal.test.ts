import { afterEach, describe, expect, it, mock } from "bun:test";
import {
	fetchSeasonalOffer,
	type SeasonalOffer,
	seasonalDealCopy,
} from "./seasonal-deal.ts";

const realFetch = globalThis.fetch;
const previousServerUrl = process.env.NEXT_PUBLIC_SERVER_URL;

afterEach(() => {
	globalThis.fetch = realFetch;
	if (previousServerUrl === undefined) {
		delete process.env.NEXT_PUBLIC_SERVER_URL;
	} else {
		process.env.NEXT_PUBLIC_SERVER_URL = previousServerUrl;
	}
});

function answer(respond: () => Response) {
	process.env.NEXT_PUBLIC_SERVER_URL = "https://api.example.test";
	const fake = mock((_input: string | URL | Request, _init?: RequestInit) =>
		Promise.resolve().then(respond)
	);
	globalThis.fetch = fake as unknown as typeof fetch;
	return fake;
}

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

describe("running deal from the API", () => {
	it("reads the deal of the billing API", async () => {
		const fake = answer(() => Response.json({ deal: blackFriday }));

		expect(await fetchSeasonalOffer()).toEqual(blackFriday);
		expect(String(fake.mock.calls[0]?.[0])).toBe(
			"https://api.example.test/api/billing/deal"
		);
	});

	it("shows no banner when no deal runs or the answer has none", async () => {
		answer(() => Response.json({ deal: null }));
		expect(await fetchSeasonalOffer()).toBeNull();

		answer(() => Response.json({}));
		expect(await fetchSeasonalOffer()).toBeNull();
	});

	it("shows no banner when the API fails, answers an error or sends no JSON", async () => {
		answer(() => new Response("", { status: 500 }));
		expect(await fetchSeasonalOffer()).toBeNull();

		answer(() => new Response("<html>", { status: 200 }));
		expect(await fetchSeasonalOffer()).toBeNull();

		answer(() => {
			throw new TypeError("fetch failed");
		});
		expect(await fetchSeasonalOffer()).toBeNull();
	});
});
