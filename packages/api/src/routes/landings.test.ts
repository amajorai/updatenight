import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";

type Row = Record<string, unknown>;

let entryRows: Row[] = [];
let entryOne: Row | null = null;
let brandRows: Row[] = [];
let newsRows: Row[] = [];
let entryFilters: Row[] = [];
let countFilters: Row[] = [];
let brandFilters: Row[] = [];
let newsFilters: Row[] = [];
let newsLog: QueryLog = {};

mock.module("@updatenight/db", () => ({
	Entry: {
		countDocuments: (filter: Row) => {
			countFilters.push(filter);
			return Promise.resolve(entryRows.length);
		},
		find: (filter: Row) => {
			entryFilters.push(filter);
			return fakeQuery(() => entryRows);
		},
		findOne: (filter: Row) => {
			entryFilters.push(filter);
			return fakeQuery(() => entryOne);
		},
	},
	Brand: {
		find: (filter: Row) => {
			brandFilters.push(filter);
			return fakeQuery(() => brandRows);
		},
	},
	News: {
		find: (filter: Row) => {
			newsFilters.push(filter);
			return fakeQuery(() => newsRows, newsLog);
		},
	},
}));

const { landings, ENTRY_NEWS_LIMIT } = await import("./landings.ts");

beforeEach(() => {
	entryRows = [];
	entryOne = null;
	brandRows = [];
	newsRows = [];
	entryFilters = [];
	countFilters = [];
	brandFilters = [];
	newsFilters = [];
	newsLog = {};
});

describe("GET /landings/category", () => {
	it("reads only published entries of the kind and category", async () => {
		entryRows = [
			{
				kind: "tool",
				slug: "a",
				name: "A",
				categories: ["Security"],
				brandId: "b1",
			},
		];
		brandRows = [{ _id: "b1", name: "Acme", slug: "acme" }];
		const res = await landings.request("/category?kind=tool&category=Security");
		expect(res.status).toBe(200);
		expect(entryFilters[0]).toEqual({
			status: "published",
			kind: "tool",
			categories: "Security",
		});
		expect(countFilters[0]).toEqual({ status: "published", kind: "tool" });
		expect(brandFilters[0]).toEqual({ _id: { $in: ["b1"] } });
		const body = (await res.json()) as Row;
		expect(body.category).toEqual({ name: "Security", slug: "security" });
		expect(body.count).toBe(1);
		expect(body.indexable).toBe(false);
		expect(body.publishers).toEqual([{ name: "Acme", slug: "acme", count: 1 }]);
	});

	it("skips the brand lookup when no entry has a publisher", async () => {
		entryRows = [{ kind: "mcp", slug: "a", name: "A", categories: ["MCP"] }];
		const res = await landings.request("/category?kind=mcp&category=mcp");
		expect(res.status).toBe(200);
		expect(brandFilters).toHaveLength(0);
	});

	it("answers 404 for a category outside the taxonomy", async () => {
		const res = await landings.request("/category?kind=tool&category=nope");
		expect(res.status).toBe(404);
		expect(entryFilters).toHaveLength(0);
	});

	it("rejects kinds without landings", async () => {
		const res = await landings.request(
			"/category?kind=component&category=design"
		);
		expect(res.status).toBe(400);
	});
});

describe("GET /landings/sitemap", () => {
	it("lists landing pages from published tools, skills and MCP servers", async () => {
		entryRows = ["a", "b", "c", "d"].map((slug) => ({
			kind: "skill",
			slug,
			categories: ["Productivity"],
			tags: ["kanban", "invoicing"],
		}));
		const res = await landings.request("/sitemap");
		expect(res.status).toBe(200);
		expect(entryFilters[0]).toEqual({
			status: "published",
			kind: { $in: ["tool", "skill", "mcp"] },
		});
		const body = (await res.json()) as { items: { path: string }[] };
		expect(body.items.map((item) => item.path)).toEqual([
			"/skills/a/alternatives",
			"/skills/b/alternatives",
			"/skills/c/alternatives",
			"/skills/d/alternatives",
		]);
	});
});

describe("GET /landings/overview", () => {
	it("answers the totals and the pages of the published catalog", async () => {
		entryRows = [{ kind: "tool", slug: "a", name: "A", categories: [] }];
		const res = await landings.request("/overview");
		expect(res.status).toBe(200);
		expect(entryFilters[0]).toEqual({
			status: "published",
			kind: { $in: ["tool", "skill", "mcp"] },
		});
		const body = (await res.json()) as Row;
		expect(body.totals).toEqual({ mcp: 0, skill: 0, tool: 1 });
		expect(body.comparisons).toEqual([]);
	});
});

describe("GET /landings/compare", () => {
	const tool = (slug: string): Row => ({
		brandId: "b1",
		categories: ["Productivity"],
		github: { pushedAt: "2026-12-20T00:00:00Z", stars: 5000 },
		kind: "tool",
		name: slug,
		pricing: "open-source",
		slug,
		tagline: "A knowledge base and a kanban board",
		tags: ["knowledge-base", "kanban"],
	});

	it("reads only the two published tools of the pair", async () => {
		entryRows = [tool("alpha"), tool("beta")];
		brandRows = [{ _id: "b1", name: "Acme", slug: "acme" }];
		const res = await landings.request("/compare?pair=beta-vs-alpha");
		expect(res.status).toBe(200);
		expect(entryFilters[0]).toEqual({
			status: "published",
			kind: "tool",
			slug: { $in: ["beta", "alpha"] },
		});
		const body = (await res.json()) as { a: Row; b: Row; pair: string };
		expect(body.pair).toBe("alpha-vs-beta");
		expect([body.a.slug, body.b.slug]).toEqual(["alpha", "beta"]);
	});

	it("answers 404 for a tool that is gone and for no pair at all", async () => {
		entryRows = [tool("alpha")];
		expect((await landings.request("/compare?pair=alpha-vs-beta")).status).toBe(
			404
		);
		entryFilters = [];
		expect((await landings.request("/compare?pair=alpha")).status).toBe(404);
		expect(
			(await landings.request(`/compare?pair=${"a-vs-".repeat(60)}b`)).status
		).toBe(404);
		expect(entryFilters).toHaveLength(0);
	});
});

describe("GET /landings/entry-news/:entryId", () => {
	it("returns published news that name the entry", async () => {
		newsRows = [{ title: "Launch", sourceUrl: "https://example.com/a" }];
		const id = "0123456789abcdef01234567";
		const res = await landings.request(`/entry-news/${id}`);
		expect(res.status).toBe(200);
		expect(newsFilters[0]).toEqual({ status: "published", relatedEntries: id });
		expect(newsLog.limit).toBe(ENTRY_NEWS_LIMIT);
		expect(((await res.json()) as { items: Row[] }).items).toEqual(newsRows);
		// No story here has an outlet, so no publisher is read.
		expect(brandFilters).toHaveLength(0);
	});

	it("gives each story the profile of its outlet with one publisher query", async () => {
		newsRows = [
			{ _id: "news-1", title: "Launch", brandId: "brand-tc" },
			{ _id: "news-2", title: "Update", brandId: "brand-verge" },
			{ _id: "news-3", title: "Review", brandId: "brand-tc" },
			{ _id: "news-4", title: "Loose" },
			{ _id: "news-5", title: "Orphan", brandId: "brand-gone" },
		];
		brandRows = [
			{
				_id: "brand-tc",
				logo: "https://cdn.example.test/tc.png",
				name: "TechCrunch",
				slug: "techcrunch",
			},
			{ _id: "brand-verge", name: "The Verge", slug: "the-verge" },
		];
		const res = await landings.request("/entry-news/0123456789abcdef01234567");
		const { items } = (await res.json()) as { items: Row[] };

		const techcrunch = {
			logo: "https://cdn.example.test/tc.png",
			name: "TechCrunch",
			slug: "techcrunch",
		};
		// The same outlet as in the news list: no logo field without a logo,
		// no outlet for a story without one or whose publisher is gone.
		expect(items).toEqual([
			{ _id: "news-1", title: "Launch", outlet: techcrunch },
			{
				_id: "news-2",
				title: "Update",
				outlet: { name: "The Verge", slug: "the-verge" },
			},
			{ _id: "news-3", title: "Review", outlet: techcrunch },
			{ _id: "news-4", title: "Loose" },
			{ _id: "news-5", title: "Orphan" },
		]);
		expect(brandFilters).toEqual([
			{ _id: { $in: ["brand-tc", "brand-verge", "brand-gone"] } },
		]);
		// The reference is read for the lookup and never sent.
		expect(newsLog.select?.split(" ").sort()).toEqual([
			"brandId",
			"postedAt",
			"sourceName",
			"sourceUrl",
			"title",
		]);
		expect(JSON.stringify(items)).not.toContain("brand");
	});

	it("answers 404 for an id that is not an ObjectId", async () => {
		const res = await landings.request("/entry-news/not-an-id");
		expect(res.status).toBe(404);
		expect(newsFilters).toHaveLength(0);
	});
});

describe("GET /landings/alternatives", () => {
	it("ranks published entries of the kind that share a category", async () => {
		const tags = ["sast", "secrets"];
		entryOne = {
			kind: "tool",
			slug: "target",
			name: "Target",
			categories: ["Security"],
			tags,
		};
		entryRows = ["a", "b"].map((slug) => ({
			kind: "tool",
			slug,
			name: slug,
			categories: ["Security"],
			tags,
		}));
		const res = await landings.request("/alternatives?kind=tool&slug=target");
		expect(res.status).toBe(200);
		expect(entryFilters[0]).toEqual({
			kind: "tool",
			slug: "target",
			status: "published",
		});
		expect(entryFilters[1]).toEqual({
			status: "published",
			kind: "tool",
			categories: { $in: ["Security"] },
			slug: { $ne: "target" },
		});
		const body = (await res.json()) as Row;
		expect(body.count).toBe(2);
		expect(body.indexable).toBe(false);
	});

	it("answers 404 for an entry that is not published", async () => {
		const res = await landings.request("/alternatives?kind=tool&slug=gone");
		expect(res.status).toBe(404);
	});

	it("does not query candidates for an entry without categories", async () => {
		entryOne = {
			kind: "skill",
			slug: "lonely",
			name: "Lonely",
			categories: [],
		};
		const res = await landings.request("/alternatives?kind=skill&slug=lonely");
		expect(res.status).toBe(200);
		expect(entryFilters).toHaveLength(1);
		expect(((await res.json()) as Row).count).toBe(0);
	});
});
