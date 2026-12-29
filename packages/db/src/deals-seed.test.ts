import { describe, expect, it, mock } from "bun:test";

type Row = Record<string, unknown>;

// An in-memory Campaign collection with the unique slug of the real one.
const stored = new Map<string, Row>();
const updateOne = mock(
	(filter: { slug: string }, update: { $setOnInsert: Row }) => {
		if (stored.has(filter.slug)) {
			return Promise.resolve({ upsertedCount: 0 });
		}
		stored.set(filter.slug, { ...update.$setOnInsert });
		return Promise.resolve({ upsertedCount: 1 });
	}
);
mock.module("./models/campaign.model.ts", () => ({
	Campaign: {
		updateOne,
		exists: ({ slug }: { slug: string }) =>
			Promise.resolve(stored.has(slug) ? { _id: slug } : null),
	},
}));

const { campaignStatusAt } = await import("./deals-calendar.ts");
const { campaignSeedDocument, describeCampaignSeed, seedDealCampaigns } =
	await import("./deals-seed.ts");
const { upcomingSeasons } = await import("./deals-seasons.ts");
const { isLocalDatabaseUrl, SAMPLE_DEALS, SAMPLE_MERCHANT_URL_PATTERN } =
	await import("./deals-sample.ts");

const SEED_TIME = new Date("2026-11-29T08:30:00.000Z");

function seedBySlug(slug: string) {
	const seed = upcomingSeasons(SEED_TIME).find((item) => item.slug === slug);
	if (!seed) {
		throw new Error(`no seed ${slug}`);
	}
	return seed;
}

describe("campaign seeds", () => {
	it("puts 12.12 on 12 December in Singapore time, SEA countries, Singapore first", () => {
		const doc = campaignSeedDocument(seedBySlug("12-12-2026"), SEED_TIME);
		expect(doc.startsAt.toISOString()).toBe("2026-12-11T16:00:00.000Z");
		expect(doc.endsAt.toISOString()).toBe("2026-12-12T16:00:00.000Z");
		expect(doc.countries[0]).toBe("SG");
		expect(doc.countries).toContain("MY");
		expect(doc.kinds).toEqual(["software", "shop"]);
		expect(doc.inviteAt.toISOString()).toBe("2026-11-11T16:00:00.000Z");
		expect(doc.reminderAt.toISOString()).toBe("2026-12-04T16:00:00.000Z");
		// Invites were due on 11 Nov, so on 29 Nov the campaign is open.
		expect(doc.status).toBe("open");
	});

	it("runs BFCM 2027 worldwide from Friday 26 to Monday 29 November", () => {
		const doc = campaignSeedDocument(seedBySlug("bfcm-2027"), SEED_TIME);
		expect(doc.countries).toEqual(["WW"]);
		expect(doc.startsAt.getUTCDay()).toBe(5);
		expect(doc.startsAt.toISOString()).toBe("2027-11-26T00:00:00.000Z");
		expect(doc.endsAt.toISOString()).toBe("2027-11-30T08:00:00.000Z");
		expect(doc.inviteAt.toISOString()).toBe("2027-10-27T00:00:00.000Z");
		expect(doc.status).toBe("upcoming");
	});

	it("inserts each campaign once and leaves existing ones alone", async () => {
		stored.clear();
		const first = await seedDealCampaigns(SEED_TIME);
		expect(first).toEqual({
			dryRun: false,
			inserted: ["12-12-2026", "bfcm-2027"],
			existing: [],
		});
		const edited = stored.get("12-12-2026");
		if (edited) {
			edited.name = "Edited by an admin";
		}
		const second = await seedDealCampaigns(SEED_TIME);
		expect(second).toEqual({
			dryRun: false,
			inserted: [],
			existing: ["12-12-2026", "bfcm-2027"],
		});
		expect(stored.get("12-12-2026")?.name).toBe("Edited by an admin");
		expect(stored.size).toBe(2);
	});

	it("counts in a dry run and writes nothing", async () => {
		stored.clear();
		stored.set("12-12-2026", { slug: "12-12-2026" });
		updateOne.mockClear();
		const result = await seedDealCampaigns(SEED_TIME, true);
		expect(result).toEqual({
			dryRun: true,
			inserted: ["bfcm-2027"],
			existing: ["12-12-2026"],
		});
		expect(updateOne).not.toHaveBeenCalled();
		expect(stored.size).toBe(1);
		expect(describeCampaignSeed(result)).toBe(
			"Deal campaigns: 1 would be inserted (bfcm-2027), 1 already there (12-12-2026)."
		);
	});
});

describe("campaignStatusAt", () => {
	const campaign = {
		inviteAt: new Date("2026-11-11T16:00:00.000Z"),
		endsAt: new Date("2026-12-12T16:00:00.000Z"),
	};

	it("is upcoming before inviteAt, open from inviteAt, closed from endsAt", () => {
		expect(
			campaignStatusAt(campaign, new Date("2026-11-11T15:59:59.999Z"))
		).toBe("upcoming");
		expect(
			campaignStatusAt(campaign, new Date("2026-11-11T16:00:00.000Z"))
		).toBe("open");
		expect(
			campaignStatusAt(campaign, new Date("2026-12-12T15:59:59.999Z"))
		).toBe("open");
		expect(
			campaignStatusAt(campaign, new Date("2026-12-12T16:00:00.000Z"))
		).toBe("closed");
	});
});

describe("sample deals script", () => {
	it("accepts only databases on this machine", () => {
		expect(isLocalDatabaseUrl("mongodb://localhost:27018/updatenight")).toBe(
			true
		);
		expect(isLocalDatabaseUrl("mongodb://127.0.0.1:27018/updatenight")).toBe(
			true
		);
		expect(isLocalDatabaseUrl("mongodb://[::1]:27018/updatenight")).toBe(true);
		expect(
			isLocalDatabaseUrl("mongodb://user:pw@localhost:27018/updatenight")
		).toBe(true);
		expect(isLocalDatabaseUrl("mongodb+srv://cluster.example.net/db")).toBe(
			false
		);
		expect(isLocalDatabaseUrl("mongodb://10.0.0.5:27017/updatenight")).toBe(
			false
		);
		expect(
			isLocalDatabaseUrl("mongodb://localhost:27018,db.example.com:27017/x")
		).toBe(false);
		expect(isLocalDatabaseUrl("mongodb://localhost.evil.com/x")).toBe(false);
		expect(isLocalDatabaseUrl("")).toBe(false);
	});

	it("keeps every sample merchant on the reserved .example domain", () => {
		for (const deal of SAMPLE_DEALS) {
			expect(deal.merchantUrl).toMatch(SAMPLE_MERCHANT_URL_PATTERN);
			expect(deal.dealUrl).toMatch(SAMPLE_MERCHANT_URL_PATTERN);
			expect(deal.headline.startsWith("Sample:")).toBe(true);
		}
	});

	it("never matches a real merchant with the removal pattern", () => {
		expect("https://notion.so/").not.toMatch(SAMPLE_MERCHANT_URL_PATTERN);
		expect("https://example.com/").not.toMatch(SAMPLE_MERCHANT_URL_PATTERN);
		expect("https://shop.example.com/").not.toMatch(
			SAMPLE_MERCHANT_URL_PATTERN
		);
	});
});
