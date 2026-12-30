import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "./testing/fake-query.ts";

type Row = Record<string, unknown>;

const CAMPAIGN_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const SHOP_ONLY_CAMPAIGN_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";
const MISSING_CAMPAIGN_ID = "cccccccccccccccccccccccc";
const SPONSORSHIP_ID = "dddddddddddddddddddddddd";
const NOW = new Date("2026-12-01T00:00:00.000Z");

// In-memory stand-ins for the Deal and Campaign models: the unique index on
// campaign and link is the only database rule createDeal relies on.
const campaigns: Row[] = [
	{ _id: CAMPAIGN_ID, kinds: ["software", "shop"] },
	{ _id: SHOP_ONLY_CAMPAIGN_ID, kinds: ["shop"] },
];
let deals: Row[] = [];
let idSequence = 0;

const createDealRow = mock((fields: Row) => {
	const duplicate = deals.some(
		(row) =>
			row.campaignId === fields.campaignId && row.dealUrl === fields.dealUrl
	);
	if (duplicate) {
		return Promise.reject(
			Object.assign(new Error("E11000 duplicate key error"), { code: 11_000 })
		);
	}
	idSequence += 1;
	const row = { ...fields, _id: `deal-${idSequence}` };
	deals.push(row);
	return Promise.resolve(row);
});

mock.module("./models/deal.model.ts", () => ({
	Deal: {
		create: createDealRow,
		findOne: (filter: Row) =>
			fakeQuery(
				deals.find(
					(row) =>
						row.campaignId === filter.campaignId &&
						row.dealUrl === filter.dealUrl
				) ?? null
			),
	},
}));
mock.module("./models/campaign.model.ts", () => ({
	Campaign: {
		findById: (id: string) =>
			fakeQuery(campaigns.find((row) => row._id === id) ?? null),
	},
}));

const {
	buildDealDocument,
	campaignSchedule,
	createDeal,
	DealInputError,
	normalizeDealCountries,
} = await import("./deals.ts");

type Input = Parameters<typeof buildDealDocument>[0];

function input(overrides: Partial<Input> = {}): Input {
	return {
		campaignId: CAMPAIGN_ID,
		countries: ["sg", "MY"],
		dealUrl: "https://example.com/pricing?deal=1212",
		endsAt: "2026-12-13T16:00:00.000Z",
		headline: "40% off the yearly plan",
		kind: "software",
		merchantName: "Example",
		merchantUrl: "https://example.com",
		startsAt: "2026-12-11T16:00:00.000Z",
		...overrides,
	};
}

function fieldOf(run: () => unknown): string | undefined {
	try {
		run();
	} catch (error) {
		if (error instanceof DealInputError) {
			return error.field;
		}
		throw error;
	}
	return;
}

beforeEach(() => {
	deals = [];
	idSequence = 0;
	createDealRow.mockClear();
});

describe("normalizeDealCountries", () => {
	it("upper cases, trims and drops repeated codes", () => {
		expect(normalizeDealCountries([" sg", "MY", "my", "SG "])).toEqual([
			"SG",
			"MY",
		]);
	});

	it("keeps only WW when a worldwide deal also lists countries", () => {
		expect(normalizeDealCountries(["SG", "ww", "US"])).toEqual(["WW"]);
	});

	it("rejects an empty list and codes that are not two letters", () => {
		expect(fieldOf(() => normalizeDealCountries([]))).toBe("countries");
		expect(fieldOf(() => normalizeDealCountries(["  "]))).toBe("countries");
		expect(fieldOf(() => normalizeDealCountries(["SGP"]))).toBe("countries");
		expect(fieldOf(() => normalizeDealCountries(["S1"]))).toBe("countries");
	});
});

describe("campaignSchedule", () => {
	it("invites 30 days and reminds 7 days before the start", () => {
		const schedule = campaignSchedule(new Date("2026-12-12T00:00:00.000Z"));
		expect(schedule.inviteAt.toISOString()).toBe("2026-11-12T00:00:00.000Z");
		expect(schedule.reminderAt.toISOString()).toBe("2026-12-05T00:00:00.000Z");
	});
});

describe("buildDealDocument", () => {
	it("keeps scraped, owner and member deals in draft whatever status they ask for", () => {
		for (const source of ["scraped", "owner", "member"] as const) {
			const fields = buildDealDocument(
				input({ status: "published", featured: "hero" }),
				{ source, now: NOW }
			);
			expect(fields.status).toBe("draft");
			expect(fields.featured).toBe("none");
			expect(fields.publishedAt).toBeUndefined();
			expect(fields.source).toBe(source);
		}
	});

	it("keeps who proposed a member deal, and only for a member deal", () => {
		const options = { now: NOW, proposedBy: "user-1" };
		expect(
			buildDealDocument(input(), { ...options, source: "member" }).proposedBy
		).toBe("user-1");
		expect(
			buildDealDocument(input(), { ...options, source: "owner" }).proposedBy
		).toBeUndefined();
	});

	it("lets an admin publish, feature and link a sponsorship", () => {
		const fields = buildDealDocument(
			input({
				featured: "hero",
				sponsorshipId: SPONSORSHIP_ID,
				status: "published",
			}),
			{ source: "admin", now: NOW }
		);
		expect(fields.status).toBe("published");
		expect(fields.publishedAt).toEqual(NOW);
		expect(fields.featured).toBe("hero");
		expect(fields.sponsorshipId).toBe(SPONSORSHIP_ID);
	});

	it("makes an admin deal a draft when no status is given", () => {
		const fields = buildDealDocument(input(), { source: "admin", now: NOW });
		expect(fields.status).toBe("draft");
	});

	it("normalizes text, dates and countries and starts clicks at 0", () => {
		const fields = buildDealDocument(
			input({ code: "  SAVE40 ", headline: "  40% off  ", category: " " }),
			{ source: "owner", now: NOW }
		);
		expect(fields.headline).toBe("40% off");
		expect(fields.code).toBe("SAVE40");
		expect("category" in fields).toBe(false);
		expect(fields.countries).toEqual(["SG", "MY"]);
		expect(fields.startsAt).toEqual(new Date("2026-12-11T16:00:00.000Z"));
		expect(fields.clicks).toBe(0);
	});

	it("stores the slug of a category, also when it gets the name", () => {
		const category = (value: string) =>
			buildDealDocument(input({ category: value }), {
				source: "scraped",
				now: NOW,
			}).category;
		expect(category("Developer Tools")).toBe("developer-tools");
		expect(category("developer-tools")).toBe("developer-tools");
		expect(category(" Food & drink ")).toBe("food-and-drink");
	});

	it("names the wrong field", () => {
		const cases: [Partial<Input>, string][] = [
			[{ campaignId: "not-an-id" }, "campaignId"],
			[{ dealUrl: "javascript:alert(1)" }, "dealUrl"],
			[{ merchantUrl: "ftp://example.com" }, "merchantUrl"],
			[{ affiliateUrl: "example.com/ref" }, "affiliateUrl"],
			[{ headline: "   " }, "headline"],
			[{ headline: "x".repeat(301) }, "headline"],
			[{ discountPercent: 0 }, "discountPercent"],
			[{ discountPercent: 101 }, "discountPercent"],
			[{ discountPercent: Number.NaN }, "discountPercent"],
			[{ endsAt: "not a date" }, "endsAt"],
			[{ endsAt: "2026-12-11T16:00:00.000Z" }, "endsAt"],
			[{ kind: "hardware" as Input["kind"] }, "kind"],
		];
		for (const [overrides, field] of cases) {
			expect(
				fieldOf(() =>
					buildDealDocument(input(overrides), { source: "scraped", now: NOW })
				)
			).toBe(field);
		}
	});

	it("rejects an unknown status or tier from an admin", () => {
		expect(
			fieldOf(() =>
				buildDealDocument(input({ status: "live" as Input["status"] }), {
					source: "admin",
				})
			)
		).toBe("status");
		expect(
			fieldOf(() =>
				buildDealDocument(input({ featured: "gold" as Input["featured"] }), {
					source: "admin",
				})
			)
		).toBe("featured");
	});
});

describe("createDeal", () => {
	it("stores a new deal and returns its id and status", async () => {
		const result = await createDeal(input(), { source: "scraped", now: NOW });
		expect(result).toEqual({
			created: true,
			id: "deal-1",
			rejected: false,
			status: "draft",
		});
		expect(deals).toHaveLength(1);
	});

	it("returns the existing deal for the same link and campaign", async () => {
		await createDeal(input(), { source: "admin" });
		const second = await createDeal(input({ headline: "Changed" }), {
			source: "scraped",
		});
		expect(second.created).toBe(false);
		expect(second.id).toBe("deal-1");
		expect(deals).toHaveLength(1);
		expect(deals[0]?.headline).toBe("40% off the yearly plan");
	});

	it("tells the scraper when the existing deal was rejected", async () => {
		await createDeal(input(), { source: "scraped" });
		const stored = deals[0];
		if (stored) {
			stored.status = "expired";
			stored.rejectedAt = NOW;
		}
		const again = await createDeal(input(), { source: "scraped" });
		expect(again).toEqual({
			created: false,
			id: "deal-1",
			rejected: true,
			status: "expired",
		});
	});

	it("refuses a missing campaign or a kind the campaign does not take", async () => {
		await expect(
			createDeal(input({ campaignId: MISSING_CAMPAIGN_ID }), {
				source: "owner",
			})
		).rejects.toMatchObject({ field: "campaignId" });
		await expect(
			createDeal(input({ campaignId: SHOP_ONLY_CAMPAIGN_ID }), {
				source: "owner",
			})
		).rejects.toMatchObject({ field: "kind" });
		expect(createDealRow).not.toHaveBeenCalled();
	});

	it("passes other database errors on", async () => {
		createDealRow.mockImplementationOnce(() =>
			Promise.reject(new Error("connection lost"))
		);
		await expect(createDeal(input(), { source: "admin" })).rejects.toThrow(
			"connection lost"
		);
	});
});
