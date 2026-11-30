import { afterEach, describe, expect, it, mock } from "bun:test";
import {
	fetchSeasonalOffer,
	formatDealEnd,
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

// The 2026 windows as /api/billing/deal returns them.
const blackFriday: SeasonalOffer = {
	code: "BF30",
	name: "Black Friday",
	percentOff: 30,
	startsAt: "2026-11-26T10:00:00.000Z",
	endsAt: "2026-11-30T12:00:00.000Z",
	lifetime: true,
	firstMonth: true,
};
const cyberMonday: SeasonalOffer = {
	...blackFriday,
	code: "CM30",
	name: "Cyber Monday",
	startsAt: "2026-11-29T10:00:00.000Z",
	endsAt: "2026-12-01T12:00:00.000Z",
};
const duringBlackFriday = new Date("2026-11-28T09:00:00.000Z");
const duringCyberMonday = new Date("2026-11-30T15:00:00.000Z");

describe("seasonal deal banner copy", () => {
	it("shows nothing when no deal runs", () => {
		expect(seasonalDealCopy(null, "members", duringBlackFriday)).toBeNull();
		expect(seasonalDealCopy(null, "sponsors", duringBlackFriday)).toBeNull();
	});

	it("tells members about Lifetime and the first month of a plan", () => {
		expect(seasonalDealCopy(blackFriday, "members", duringBlackFriday)).toEqual(
			{
				title: "Black Friday: 30% off",
				offer:
					"30% off Lifetime, and 30% off the first month of a monthly plan.",
				code: "BF30",
				endsAt: "30 November at 12:00 UTC",
			}
		);
	});

	it("tells sponsors about the first month only", () => {
		expect(
			seasonalDealCopy(cyberMonday, "sponsors", duringCyberMonday)
		).toEqual({
			title: "Cyber Monday: 30% off",
			offer:
				"30% off the first month of a monthly sponsorship, and 30% off a 30 day Spotlight.",
			code: "CM30",
			endsAt: "1 December at 12:00 UTC",
		});
	});

	it("only names what this server sells", () => {
		expect(
			seasonalDealCopy(
				{ ...blackFriday, firstMonth: false },
				"members",
				duringBlackFriday
			)?.offer
		).toBe("30% off Lifetime.");
		expect(
			seasonalDealCopy(
				{ ...blackFriday, lifetime: false },
				"members",
				duringBlackFriday
			)?.offer
		).toBe("30% off the first month of a monthly plan.");
		expect(
			seasonalDealCopy(
				{ ...blackFriday, firstMonth: false },
				"sponsors",
				duringBlackFriday
			)
		).toBeNull();
	});

	it("drops a deal whose times cannot be read", () => {
		expect(
			seasonalDealCopy(
				{ ...blackFriday, endsAt: "soon" },
				"members",
				duringBlackFriday
			)
		).toBeNull();
		expect(
			seasonalDealCopy(
				{ ...blackFriday, startsAt: "" },
				"members",
				duringBlackFriday
			)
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

describe("seasonal deal end", () => {
	for (const [deal, end] of [
		[blackFriday, "2026-11-30T12:00:00.000Z"],
		[cyberMonday, "2026-12-01T12:00:00.000Z"],
	] as const) {
		const endsAt = new Date(end);

		it(`shows ${deal.code} until the last millisecond before its end`, () => {
			const before = new Date(endsAt.getTime() - 1);
			expect(seasonalDealCopy(deal, "members", before)?.code).toBe(deal.code);
			expect(seasonalDealCopy(deal, "sponsors", before)?.code).toBe(deal.code);
		});

		it(`hides ${deal.code} and its code at its end`, () => {
			expect(seasonalDealCopy(deal, "members", endsAt)).toBeNull();
			expect(seasonalDealCopy(deal, "sponsors", endsAt)).toBeNull();
		});

		it(`hides ${deal.code} after its end, even from a cached answer`, () => {
			const after = new Date(endsAt.getTime() + 60_000);
			expect(seasonalDealCopy(deal, "members", after)).toBeNull();
			expect(seasonalDealCopy(deal, "sponsors", after)).toBeNull();
		});
	}

	it("hides a deal before its start", () => {
		const before = new Date(new Date(blackFriday.startsAt).getTime() - 1);
		expect(seasonalDealCopy(blackFriday, "members", before)).toBeNull();
	});

	it("prints the end with its time zone", () => {
		expect(formatDealEnd(new Date("2026-11-30T12:00:00.000Z"))).toBe(
			"30 November at 12:00 UTC"
		);
		expect(formatDealEnd(new Date("2027-11-29T23:59:00.000Z"))).toBe(
			"29 November at 23:59 UTC"
		);
	});
});
