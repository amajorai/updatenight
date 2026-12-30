import { beforeEach, describe, expect, it } from "bun:test";
import {
	at,
	brandReads,
	CLOSED,
	campaigns,
	deal,
	dealFindOnes,
	deals,
	dealUpdates,
	ENDED,
	entryReads,
	ids,
	list,
	OPEN,
	type Row,
	resetDealsFixtures,
	stubs,
	UPCOMING,
} from "./deals.fixtures.ts";

beforeEach(resetDealsFixtures);

describe("GET /api/campaigns", () => {
	it("lists open and upcoming campaigns that have not ended, soonest first", async () => {
		const response = await campaigns.request("/");
		const body = (await response.json()) as { campaigns: Row[] };
		expect(response.status).toBe(200);
		expect(body.campaigns.map((row) => row.slug)).toEqual([
			"12-12-2026",
			"bfcm-2027",
		]);
	});
});

describe("GET /api/campaigns/calendar", () => {
	it("lists the campaigns that are not over with the date submissions open", async () => {
		const response = await campaigns.request("/calendar");
		const body = (await response.json()) as { seasons: Row[] };
		expect(response.status).toBe(200);
		const stored = body.seasons.filter((season) => season.page);
		expect(stored.map((season) => season.slug)).toEqual([
			"12-12-2026",
			"bfcm-2027",
		]);
		expect(stored.map((season) => season.takesProposals)).toEqual([
			true,
			false,
		]);
		expect(stored[1]?.submissionsOpenAt).toBe(at(270).toISOString());
	});

	it("adds the yearly seasons that have no campaign yet", async () => {
		const response = await campaigns.request("/calendar");
		const { seasons } = (await response.json()) as { seasons: Row[] };
		const planned = seasons.filter((season) => !season.page);
		expect(planned.length).toBeGreaterThan(0);
		for (const season of planned) {
			expect(season.takesProposals).toBe(false);
			expect(String(season.submissionsOpenAt) < String(season.startsAt)).toBe(
				true
			);
		}
	});
});

describe("GET /api/deals filters", () => {
	it("returns only published deals that have not ended", async () => {
		stubs.dealRows = [
			deal("live", {}),
			deal("draft", { status: "draft" }),
			deal("expired", { status: "expired" }),
			deal("past-end", { endsAt: at(-0.01) }),
		];
		const { body } = await list("");
		expect(ids(body.deals)).toEqual(["live"]);
	});

	it("hides deals of closed campaigns and of campaigns past their end", async () => {
		stubs.dealRows = [
			deal("open", {}),
			deal("upcoming", { campaignId: UPCOMING }),
			deal("closed", { campaignId: CLOSED }),
			deal("ended", { campaignId: ENDED }),
		];
		const { body } = await list("");
		expect(ids(body.deals).sort()).toEqual(["open", "upcoming"]);
	});

	it("country=SG returns SG deals and worldwide deals, not other countries", async () => {
		stubs.dealRows = [
			deal("sg", { countries: ["SG"] }),
			deal("sg-my", { countries: ["MY", "SG"] }),
			deal("ww", { countries: ["WW"] }),
			deal("my", { countries: ["MY"] }),
		];
		const { body } = await list("?country=sg");
		expect(ids(body.deals).sort()).toEqual(["sg", "sg-my", "ww"]);
	});

	it("country=WW returns only worldwide deals", async () => {
		stubs.dealRows = [
			deal("sg", { countries: ["SG"] }),
			deal("ww", { countries: ["WW"] }),
		];
		const { body } = await list("?country=WW");
		expect(ids(body.deals)).toEqual(["ww"]);
	});

	it("rejects a country that is not two letters", async () => {
		const { status } = await list("?country=Singapore");
		expect(status).toBe(400);
	});

	it("filters by campaign slug, kind and category", async () => {
		stubs.dealRows = [
			deal("soft-dev", { category: "developer-tools" }),
			deal("soft-design", { category: "design" }),
			deal("shop-dev", { kind: "shop", category: "developer-tools" }),
			deal("bfcm", { campaignId: UPCOMING, category: "developer-tools" }),
		];
		const { body } = await list(
			"?campaign=12-12-2026&kind=software&category=developer-tools"
		);
		expect(ids(body.deals)).toEqual(["soft-dev"]);
	});

	it("finds stored deals that hold the name of the category, and sends the slug", async () => {
		stubs.dealRows = [
			deal("slug", { category: "developer-tools" }),
			deal("name", { category: "Developer Tools" }),
			deal("old-slug", { category: "dev-tools" }),
			deal("design", { category: "Design" }),
			deal("food", { category: "food-and-drink" }),
			deal("none", {}),
		];
		const { body } = await list("?category=developer-tools");
		expect(ids(body.deals).sort()).toEqual(["name", "old-slug", "slug"]);
		expect(body.deals.map((item) => item.category)).toEqual([
			"developer-tools",
			"developer-tools",
			"developer-tools",
		]);
		expect(ids((await list("?category=design")).body.deals)).toEqual([
			"design",
		]);
		expect(ids((await list("?category=food-and-drink")).body.deals)).toEqual([
			"food",
		]);
	});

	it("answers 404 for an unknown campaign and an empty list for a closed one", async () => {
		expect((await list("?campaign=nope")).status).toBe(404);
		stubs.dealRows = [deal("closed", { campaignId: CLOSED })];
		const closed = await list("?campaign=closed-by-admin");
		expect(closed.status).toBe(200);
		expect(closed.body.deals).toEqual([]);
	});
});

describe("GET /api/deals order, fields and pages", () => {
	it("puts hero first, then pass, then featured, then the newest", async () => {
		stubs.dealRows = [
			deal("old", { publishedAt: at(-4) }),
			deal("featured", { featured: "featured", publishedAt: at(-4) }),
			deal("new", { publishedAt: at(-1) }),
			deal("pass", { featured: "pass", publishedAt: at(-4) }),
			deal("hero", { featured: "hero", publishedAt: at(-4) }),
		];
		const { body } = await list("");
		expect(ids(body.deals)).toEqual(["hero", "pass", "featured", "new", "old"]);
	});

	it("leaves out source, review and click fields", async () => {
		stubs.dealRows = [
			deal("one", { code: "SAVE10", entryId: "e00000000000000000000001" }),
		];
		const { body } = await list("");
		const [first] = body.deals;
		expect(first?.code).toBe("SAVE10");
		expect(first?.campaignId).toBe(OPEN);
		expect(first?.entryId).toBe("e00000000000000000000001");
		for (const field of [
			"source",
			"sourcePageUrl",
			"clicks",
			"status",
			"publishedAt",
		]) {
			expect(first).not.toHaveProperty(field);
		}
	});

	it("joins the published catalog entry and its brand logo", async () => {
		const withLogo = "e00000000000000000000001";
		const noBrand = "e00000000000000000000002";
		const draft = "e00000000000000000000003";
		const brand = "b00000000000000000000001";
		stubs.entryRows = [
			{
				_id: withLogo,
				name: "Notes",
				slug: "notes",
				kind: "tool",
				status: "published",
				brandId: brand,
			},
			{
				_id: noBrand,
				name: "Kit",
				slug: "kit",
				kind: "mcp",
				status: "published",
			},
			{
				_id: draft,
				name: "Hidden",
				slug: "hidden",
				kind: "tool",
				status: "draft",
			},
		];
		stubs.brandRows = [{ _id: brand, logo: "https://cdn.example/notes.png" }];
		stubs.dealRows = [
			deal("a", { entryId: withLogo, publishedAt: at(-1) }),
			deal("b", { entryId: noBrand, publishedAt: at(-2) }),
			deal("c", { entryId: draft, publishedAt: at(-3) }),
			deal("d", { publishedAt: at(-4) }),
			deal("e", { entryId: withLogo, publishedAt: at(-5) }),
		];
		const { body } = await list("");
		const byId = Object.fromEntries(body.deals.map((row) => [row._id, row]));
		expect(byId.a?.entry).toEqual({
			name: "Notes",
			slug: "notes",
			kind: "tool",
			logo: "https://cdn.example/notes.png",
		});
		expect(byId.e?.entry).toEqual(byId.a?.entry);
		expect(byId.b?.entry).toEqual({ name: "Kit", slug: "kit", kind: "mcp" });
		// A draft entry is not shown; the deal keeps its entryId only.
		expect(byId.c).not.toHaveProperty("entry");
		expect(byId.c?.entryId).toBe(draft);
		expect(byId.d).not.toHaveProperty("entry");
		// One entry read for the page, each id once, published only.
		expect(entryReads).toHaveLength(1);
		expect(entryReads[0]).toEqual({
			_id: { $in: [withLogo, noBrand, draft] },
			status: "published",
		});
		expect(brandReads).toHaveLength(1);
	});

	it("reads no entries when no deal on the page has one", async () => {
		stubs.dealRows = [deal("plain", {})];
		const { body } = await list("");
		expect(body.deals[0]).not.toHaveProperty("entry");
		expect(entryReads).toHaveLength(0);
		expect(brandReads).toHaveLength(0);
	});

	it("pages with a cursor until no deal is left", async () => {
		stubs.dealRows = [1, 2, 3, 4, 5].map((n) =>
			deal(`d${n}`, { publishedAt: at(-n) })
		);
		const first = await list("?limit=2");
		expect(ids(first.body.deals)).toEqual(["d1", "d2"]);
		expect(first.body.nextCursor).toBeString();
		const second = await list(`?limit=2&cursor=${first.body.nextCursor}`);
		expect(ids(second.body.deals)).toEqual(["d3", "d4"]);
		const third = await list(`?limit=2&cursor=${second.body.nextCursor}`);
		expect(ids(third.body.deals)).toEqual(["d5"]);
		expect(third.body.nextCursor).toBeUndefined();
	});

	it("rejects a cursor it did not make", async () => {
		expect((await list("?cursor=not-a-cursor")).status).toBe(400);
	});
});

describe("GET /api/deals/:id", () => {
	const LIVE = "d0000000000000000000000a";
	const ENTRY = "e00000000000000000000001";
	const BRAND = "b00000000000000000000001";

	async function one(id: string) {
		const response = await deals.request(`/${id}`);
		return {
			status: response.status,
			body: (await response.json()) as { deal?: Row; error?: string },
		};
	}

	it("returns a published deal with its entry name and logo, no private fields", async () => {
		stubs.entryRows = [
			{
				_id: ENTRY,
				name: "Notes",
				slug: "notes",
				kind: "tool",
				status: "published",
				brandId: BRAND,
			},
		];
		stubs.brandRows = [{ _id: BRAND, logo: "https://cdn.example/notes.png" }];
		stubs.dealRows = [deal(LIVE, { code: "SAVE10", entryId: ENTRY })];
		const { status, body } = await one(LIVE);
		expect(status).toBe(200);
		expect(body.deal?._id).toBe(LIVE);
		expect(body.deal?.code).toBe("SAVE10");
		expect(body.deal?.campaignId).toBe(OPEN);
		expect(body.deal?.entry).toEqual({
			name: "Notes",
			slug: "notes",
			kind: "tool",
			logo: "https://cdn.example/notes.png",
		});
		for (const field of [
			"source",
			"sourcePageUrl",
			"clicks",
			"status",
			"publishedAt",
		]) {
			expect(body.deal).not.toHaveProperty(field);
		}
	});

	it("leaves out a draft entry and reads no entry for a deal without one", async () => {
		stubs.entryRows = [
			{
				_id: ENTRY,
				name: "Hidden",
				slug: "hidden",
				kind: "tool",
				status: "draft",
			},
		];
		stubs.dealRows = [
			deal(LIVE, { entryId: ENTRY }),
			deal("d0000000000000000000000b", {}),
		];
		const withDraft = await one(LIVE);
		expect(withDraft.body.deal).not.toHaveProperty("entry");
		expect(withDraft.body.deal?.entryId).toBe(ENTRY);
		entryReads.length = 0;
		const plain = await one("d0000000000000000000000b");
		expect(plain.status).toBe(200);
		expect(plain.body.deal).not.toHaveProperty("entry");
		expect(entryReads).toHaveLength(0);
	});

	it("answers 404 for drafts, expired or ended deals and hidden campaigns", async () => {
		stubs.dealRows = [
			deal("d00000000000000000000001", { status: "draft" }),
			deal("d00000000000000000000002", { status: "expired" }),
			deal("d00000000000000000000003", { endsAt: at(-0.01) }),
			deal("d00000000000000000000004", { campaignId: CLOSED }),
			deal("d00000000000000000000005", { campaignId: ENDED }),
		];
		for (const row of stubs.dealRows) {
			const { status, body } = await one(row._id);
			expect(status).toBe(404);
			expect(body.deal).toBeUndefined();
		}
		expect((await one("d0000000000000000000ffff")).status).toBe(404);
	});

	it("finds an id written in upper case and takes no path that is not an id", async () => {
		stubs.dealRows = [deal(LIVE, {})];
		expect((await one(LIVE.toUpperCase())).status).toBe(200);
		expect(dealFindOnes[0]).toMatchObject({ _id: LIVE, status: "published" });
		dealFindOnes.length = 0;
		expect((await deals.request("/submit")).status).toBe(404);
		expect(dealFindOnes).toHaveLength(0);
	});
});

describe("POST /api/deals/:id/click", () => {
	const id = "d00000000000000000000001";
	const click = (ip: string) =>
		deals.request(`/${id}/click`, {
			method: "POST",
			headers: { "x-forwarded-for": ip },
		});

	it("counts a published deal's click once per visitor in the window", async () => {
		expect((await click("203.0.113.1")).status).toBe(204);
		expect((await click("203.0.113.1")).status).toBe(204);
		expect((await click("203.0.113.2")).status).toBe(204);
		expect(dealUpdates).toHaveLength(2);
		expect(dealUpdates[0]).toEqual({
			filter: { _id: id, status: "published" },
			update: { $inc: { clicks: 1 } },
		});
	});

	it("does not take a path that is not a deal id", async () => {
		const response = await deals.request("/submit/click", { method: "POST" });
		expect(response.status).toBe(404);
		expect(dealUpdates).toHaveLength(0);
	});
});
