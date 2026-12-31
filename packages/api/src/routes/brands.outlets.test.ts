import { beforeEach, describe, expect, it } from "bun:test";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import type { AppEnv } from "../types.ts";
import {
	calls,
	callsOf,
	db,
	failures,
	getJson,
	type Row,
	resetOutletFixtures,
	send,
	signInAs,
} from "./brands.outlets.fixtures.ts";

// Publishers as news outlets: the kind filter of the list, the story count
// of a publisher, its stories, and what a delete does to them.

const admin = {
	id: "admin-1",
	email: "admin@example.test",
	role: "admin",
} as AppEnv["Variables"]["user"];
const member = {
	id: "user-1",
	email: "user@example.test",
	role: "user",
} as AppEnv["Variables"]["user"];

const LIST_FIELDS = ["_id", "description", "logo", "name", "slug", "verified"];

function names(rows: Row[]): unknown[] {
	return rows.map((row) => row.name);
}

beforeEach(resetOutletFixtures);

describe("the publishers list by kind", () => {
	it("lists every publisher by name without a kind, as before", async () => {
		const all = await getJson<Row[]>("");

		expect(names(all)).toEqual([
			"Acme",
			"Ars Technica",
			"Drafts Daily",
			"TechCrunch",
			"The Verge",
			"Vercel",
		]);
		expect(callsOf("Brand.find")).toEqual([
			[
				{},
				{ select: "name slug logo verified description", sort: { name: 1 } },
			],
		]);
		// No story is read and nothing is added to the rows.
		expect(calls).toHaveLength(1);
		expect(all[0]).toEqual({
			_id: "brand-acme",
			description: "Makes tools",
			name: "Acme",
			slug: "acme",
			verified: true,
		});
		for (const row of all) {
			expect(LIST_FIELDS).toEqual(expect.arrayContaining(Object.keys(row)));
		}
	});

	it("leaves the outlets the news linker made out of the tool makers", async () => {
		const makers = await getJson<Row[]>("?kind=makers");

		// Vercel makes tools and publishes news: it stays a tool maker.
		expect(names(makers)).toEqual(["Acme", "Vercel"]);
		expect(callsOf("Brand.find")[0]?.[0]).toEqual({
			createdFrom: { $ne: "news" },
		});
		expect(calls).toHaveLength(1);
		for (const row of makers) {
			expect(row).not.toHaveProperty("newsCount");
			expect(LIST_FIELDS).toEqual(expect.arrayContaining(Object.keys(row)));
		}
	});

	it("lists the outlets with their published stories, most stories first", async () => {
		const outlets = await getJson<Row[]>("?kind=outlets");

		// Ars Technica and The Verge have one story each and stay in name
		// order. The stories of Drafts Daily are drafts and count as none, so
		// it is not listed: nothing of it is public.
		expect(outlets.map((row) => [row.name, row.newsCount])).toEqual([
			["TechCrunch", 3],
			["Vercel", 2],
			["Ars Technica", 1],
			["The Verge", 1],
		]);
		expect(outlets[0]).toEqual({
			_id: "brand-tc",
			logo: "https://cdn.example.test/tc.png",
			name: "TechCrunch",
			newsCount: 3,
			slug: "techcrunch",
			verified: false,
		});
		for (const row of outlets) {
			expect([...LIST_FIELDS, "newsCount"]).toEqual(
				expect.arrayContaining(Object.keys(row))
			);
		}
		// One publisher query and one count for all of them.
		expect(calls.map((call) => call.name)).toEqual([
			"Brand.find",
			"News.aggregate",
		]);
		expect(callsOf("Brand.find")[0]?.[0]).toEqual({
			outletKey: { $type: "string" },
		});
		expect(callsOf("News.aggregate")[0]?.[0]).toEqual([
			{
				$match: {
					status: "published",
					brandId: {
						$in: [
							"brand-ars",
							"brand-drafts",
							"brand-tc",
							"brand-verge",
							"brand-vercel",
						],
					},
				},
			},
			{ $group: { _id: "$brandId", count: { $sum: 1 } } },
		]);
	});

	it("answers an empty list, without counting, when there is no outlet", async () => {
		db.brands = db.brands.filter((brand) => !brand.outletKey);

		expect(await getJson("?kind=outlets")).toEqual([]);
		expect(calls.map((call) => call.name)).toEqual(["Brand.find"]);
	});

	it.each([
		"bogus",
		"Makers",
		"",
		"makers,outlets",
	])("refuses the kind %p before any query", async (kind) => {
		const response = await send("GET", `?kind=${encodeURIComponent(kind)}`);

		expect(response.status).toBe(400);
		expect(calls).toEqual([]);
	});
});

describe("the story count of a publisher", () => {
	it("counts published stories and published entries apart", async () => {
		// Its third entry and none of its stories here are drafts.
		expect(await getJson("/vercel")).toEqual({
			_id: "brand-vercel",
			entryCount: 2,
			logo: "https://cdn.example.test/vercel.png",
			name: "Vercel",
			newsCount: 2,
			orgId: "org-vercel",
			slug: "vercel",
			verified: true,
		});
		expect(callsOf("News.countDocuments")).toEqual([
			[{ status: "published", brandId: "brand-vercel" }],
		]);
	});

	it("answers 0 for a publisher without stories, and never counts drafts", async () => {
		expect(await getJson<Row>("/acme")).toMatchObject({
			entryCount: 1,
			newsCount: 0,
		});
		expect(await getJson<Row>("/the-verge")).toMatchObject({
			entryCount: 0,
			newsCount: 1,
		});
		expect(await getJson<Row>("/techcrunch")).toMatchObject({ newsCount: 3 });
	});

	it("answers 404 for an outlet with nothing public, so it has no page", async () => {
		// Drafts Daily has only drafts, no entries and no team.
		const response = await send("GET", "/drafts-daily");

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: "Not found" });
	});

	it("keeps the profile of an outlet a team claimed, and of a tool maker", async () => {
		const drafts = db.brands.find((brand) => brand.slug === "drafts-daily");
		if (drafts) {
			drafts.orgId = "org-drafts";
		}
		db.brands.push({
			_id: "brand-empty-maker",
			name: "Empty Maker",
			slug: "empty-maker",
			verified: false,
		});

		expect(await getJson<Row>("/drafts-daily")).toMatchObject({
			entryCount: 0,
			newsCount: 0,
			orgId: "org-drafts",
		});
		expect(await getJson<Row>("/empty-maker")).toMatchObject({
			entryCount: 0,
			newsCount: 0,
		});
	});

	it("gives an outlet its page back once a story of it is published", async () => {
		const draft = db.stories.find((story) => story._id === "draft-1");
		if (draft) {
			draft.status = "published";
		}

		expect(await getJson<Row>("/drafts-daily")).toMatchObject({
			entryCount: 0,
			newsCount: 1,
		});
	});

	it("keeps what the linker stored out of the detail answers", async () => {
		for (const path of ["/techcrunch", "/by-id/brand-tc"]) {
			const brand = await getJson<Row>(path);

			expect(brand.name).toBe("TechCrunch");
			expect(brand).not.toHaveProperty("outletKey");
			expect(brand).not.toHaveProperty("createdFrom");
		}
	});
});

describe("the entries of a publisher", () => {
	it("gives every entry the publisher as its maker, without a second lookup", async () => {
		const entries = await getJson<Row[]>("/vercel/entries");

		// Published only, newest first.
		expect(entries.map((entry) => entry._id)).toEqual(["entry-3", "entry-1"]);
		for (const entry of entries) {
			expect(entry.brandId).toBe("brand-vercel");
			expect(entry.brand).toEqual({
				_id: "brand-vercel",
				logo: "https://cdn.example.test/vercel.png",
				name: "Vercel",
				slug: "vercel",
				verified: true,
			});
		}
		// The publisher is read once, by its slug, with the fields of a maker.
		expect(callsOf("Brand.findOne")).toEqual([
			[{ slug: "vercel" }, { select: "name slug logo verified" }],
		]);
		expect(callsOf("Brand.find")).toEqual([]);
	});

	it("leaves the logo out for a publisher without one", async () => {
		const [entry] = await getJson<Row[]>("/acme/entries");

		expect(entry?.brand).toEqual({
			_id: "brand-acme",
			name: "Acme",
			slug: "acme",
			verified: true,
		});
	});

	it("answers an empty list for an outlet without entries, 404 for nobody", async () => {
		expect(await getJson("/techcrunch/entries")).toEqual([]);
		expect((await send("GET", "/nobody/entries")).status).toBe(404);
		expect(callsOf("Entry.find")).toHaveLength(1);
	});
});

describe("the stories of a publisher", () => {
	const OUTLET = {
		logo: "https://cdn.example.test/tc.png",
		name: "TechCrunch",
		slug: "techcrunch",
	};

	it("lists its published stories newest first, 24 a page, to anyone", async () => {
		const page = await getJson<{ items: Row[] }>("/techcrunch/news");

		expect(page).toMatchObject({ limit: 24, page: 1, total: 3 });
		expect(page.items.map((item) => item._id)).toEqual([
			"tc-2",
			"tc-3",
			"tc-1",
		]);
		expect(callsOf("News.find")).toEqual([
			[
				{ status: "published", brandId: "brand-tc" },
				{
					limit: 24,
					select:
						"title summary sourceUrl sourceName postedAt topics category sentiment whyItMatters image media compiled.sources source.kind brandId",
					skip: 0,
					sort: { postedAt: -1 },
				},
			],
		]);
	});

	it("gives every story the list fields and the publisher as its outlet", async () => {
		const { items } = await getJson<{ items: Row[] }>("/techcrunch/news");

		expect(items[0]).toEqual({
			_id: "tc-2",
			outlet: OUTLET,
			postedAt: "2026-11-30T00:00:00.000Z",
			sourceName: "Source",
			sourceUrl: "https://example.test/tc-2",
			summary: "Summary of tc-2",
			title: "Title of tc-2",
		});
		expect(JSON.stringify(items)).not.toContain("brandId");
		expect(JSON.stringify(items)).not.toContain("brand-tc");
		// The publisher in hand answers for every story: it is read once, by
		// its slug, and never looked up again for the page.
		expect(callsOf("Brand.findOne")).toEqual([
			[{ slug: "techcrunch" }, { select: "name slug logo" }],
		]);
		expect(callsOf("Brand.find")).toEqual([]);
	});

	it("pages through the stories and answers an empty page past the end", async () => {
		const second = await getJson<{ items: Row[] }>(
			"/techcrunch/news?page=2&limit=2"
		);

		expect(second).toMatchObject({ limit: 2, page: 2, total: 3 });
		expect(second.items.map((item) => item._id)).toEqual(["tc-1"]);
		expect(await getJson("/techcrunch/news?page=9&limit=2")).toEqual({
			items: [],
			limit: 2,
			page: 9,
			total: 3,
		});
	});

	it("answers the list as it was at the moment asked for", async () => {
		await getJson("/techcrunch/news?page=2&asOf=2026-12-31T10:00:00.000Z");

		expect(callsOf("News.find")[0]?.[0]).toEqual({
			brandId: "brand-tc",
			ingestedAt: { $lte: new Date("2026-12-31T10:00:00.000Z") },
			status: "published",
		});
	});

	it("answers no stories for a publisher that has none or only drafts", async () => {
		for (const slug of ["acme", "drafts-daily"]) {
			expect(await getJson(`/${slug}/news`)).toEqual({
				items: [],
				limit: 24,
				page: 1,
				total: 0,
			});
		}
	});

	it("answers 404 for an unknown publisher without reading stories", async () => {
		const response = await send("GET", "/nobody/news");

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: "Not found" });
		expect(callsOf("News.find")).toEqual([]);
		expect(callsOf("News.countDocuments")).toEqual([]);
	});

	it.each([
		"limit=0",
		"limit=-1",
		"limit=1.5",
		"limit=201",
		"limit=all",
		"page=0",
		"page=-1",
		"page=2.5",
		"page=10001",
	])("refuses %s before any query", async (query) => {
		const response = await send("GET", `/techcrunch/news?${query}`);

		expect(response.status).toBe(400);
		expect(calls).toEqual([]);
	});

	it("accepts the largest page and limit", async () => {
		const page = await getJson<Row>("/techcrunch/news?page=10000&limit=200");

		expect(page).toMatchObject({ items: [], limit: 200, page: 10_000 });
	});
});

describe("deleting a publisher that is an outlet", () => {
	function outletOf(id: string): unknown {
		return db.stories.find((item) => item._id === id)?.brandId;
	}

	it("takes the outlet off its stories first, then deletes only that publisher", async () => {
		signInAs(admin);
		const response = await send("DELETE", "/techcrunch");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(calls.map((call) => call.name)).toEqual([
			"Brand.findOne",
			"News.updateMany",
			"Entry.updateMany",
			"Brand.deleteOne",
		]);
		expect(callsOf("News.updateMany")).toEqual([
			[{ brandId: { $in: ["brand-tc"] } }, { $unset: { brandId: 1 } }],
		]);
		expect(callsOf("Brand.deleteOne")).toEqual([[{ _id: "brand-tc" }]]);
		// Drafts too: the next sweep links every story of the outlet again.
		for (const id of ["tc-1", "tc-2", "tc-3", "tc-draft"]) {
			expect(db.stories.find((item) => item._id === id)).not.toHaveProperty(
				"brandId"
			);
		}
		// Nobody else's story and no other publisher is touched.
		expect(outletOf("verge-1")).toBe("brand-verge");
		expect(outletOf("vercel-1")).toBe("brand-vercel");
		expect(db.stories).toHaveLength(10);
		expect(db.brands.map((brand) => brand.slug).sort()).toEqual([
			"acme",
			"ars-technica",
			"drafts-daily",
			"the-verge",
			"vercel",
		]);
	});

	it("changes nothing for an unknown publisher", async () => {
		signInAs(admin);

		expect((await send("DELETE", "/nobody")).status).toBe(404);
		expect(calls.map((call) => call.name)).toEqual(["Brand.findOne"]);
		expect(db.brands).toHaveLength(6);
	});

	it("keeps the publisher when its stories could not be changed", async () => {
		signInAs(admin);
		failures.unlink = new Error("write refused");
		const { result } = await withLoggedErrors(() =>
			send("DELETE", "/techcrunch")
		);

		expect(result.status).toBe(500);
		expect(callsOf("Brand.deleteOne")).toEqual([]);
		expect(db.brands.some((brand) => brand.slug === "techcrunch")).toBe(true);
		expect(outletOf("tc-1")).toBe("brand-tc");
	});

	it("refuses visitors with 401 and users with 403 before any read or write", async () => {
		for (const [user, status] of [
			[null, 401],
			[member, 403],
		] as const) {
			signInAs(user);

			expect((await send("DELETE", "/techcrunch")).status).toBe(status);
		}
		expect(calls).toEqual([]);
		expect(outletOf("tc-1")).toBe("brand-tc");
		expect(db.brands).toHaveLength(6);
	});
});
