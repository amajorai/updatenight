import { beforeEach, describe, expect, it, mock } from "bun:test";

type Row = Record<string, unknown>;

let entryRows: Row[] = [];
let entryOne: Row | null = null;
let brandRows: Row[] = [];
let newsRows: Row[] = [];
let entryFilters: Row[] = [];
let countFilters: Row[] = [];
let brandFilters: Row[] = [];
let newsFilters: Row[] = [];
let newsLimit: number | undefined;

function query(rows: () => Row[], onLimit?: (value: number) => void) {
	const chain = {
		select: () => chain,
		sort: () => chain,
		limit: (value: number) => {
			onLimit?.(value);
			return chain;
		},
		lean: () => Promise.resolve(rows()),
	};
	return chain;
}

mock.module("@updatenight/db", () => ({
	Entry: {
		countDocuments: (filter: Row) => {
			countFilters.push(filter);
			return Promise.resolve(entryRows.length);
		},
		find: (filter: Row) => {
			entryFilters.push(filter);
			return query(() => entryRows);
		},
		findOne: (filter: Row) => {
			entryFilters.push(filter);
			return query(() => entryOne as unknown as Row[]);
		},
	},
	Brand: {
		find: (filter: Row) => {
			brandFilters.push(filter);
			return query(() => brandRows);
		},
	},
	News: {
		find: (filter: Row) => {
			newsFilters.push(filter);
			return query(
				() => newsRows,
				(value) => {
					newsLimit = value;
				}
			);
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
	newsLimit = undefined;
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

describe("GET /landings/entry-news/:entryId", () => {
	it("returns published news that name the entry", async () => {
		newsRows = [{ title: "Launch", sourceUrl: "https://example.com/a" }];
		const id = "0123456789abcdef01234567";
		const res = await landings.request(`/entry-news/${id}`);
		expect(res.status).toBe(200);
		expect(newsFilters[0]).toEqual({ status: "published", relatedEntries: id });
		expect(newsLimit).toBe(ENTRY_NEWS_LIMIT);
		expect(((await res.json()) as { items: Row[] }).items).toEqual(newsRows);
	});

	it("answers 404 for an id that is not an ObjectId", async () => {
		const res = await landings.request("/entry-news/not-an-id");
		expect(res.status).toBe(404);
		expect(newsFilters).toHaveLength(0);
	});
});

describe("GET /landings/alternatives", () => {
	it("ranks published entries of the kind that share a category", async () => {
		entryOne = {
			kind: "tool",
			slug: "target",
			name: "Target",
			categories: ["Security"],
		};
		entryRows = ["a", "b"].map((slug) => ({
			kind: "tool",
			slug,
			name: slug,
			categories: ["Security"],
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
