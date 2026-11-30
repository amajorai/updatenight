import { beforeEach, describe, expect, it, mock } from "bun:test";

let entryFilter: Record<string, unknown> | undefined;
let newsFilter: Record<string, unknown> | undefined;
let profileFilter: Record<string, unknown> | undefined;

interface QueryCalls {
	limit?: number;
	select?: string;
	skip?: number;
	sort?: Record<string, number>;
}
let entryCalls: QueryCalls = {};
let newsCalls: QueryCalls = {};

interface QueryChain<T> {
	lean: () => Promise<T[]>;
	limit: (value: number) => QueryChain<T>;
	select: (value: string) => QueryChain<T>;
	skip: (value: number) => QueryChain<T>;
	sort: (value: Record<string, number>) => QueryChain<T>;
}

/** A Mongoose query stand-in that records its chain and answers `rows`. */
function query<T>(rows: T[], calls: QueryCalls): QueryChain<T> {
	const chain: QueryChain<T> = {
		lean: async () => rows,
		limit(value) {
			calls.limit = value;
			return chain;
		},
		select(value) {
			calls.select = value;
			return chain;
		},
		skip(value) {
			calls.skip = value;
			return chain;
		},
		sort(value) {
			calls.sort = value;
			return chain;
		},
	};
	return chain;
}

const entryRows = [
	{
		kind: "tool",
		slug: "vector-atlas",
		updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	},
	{
		kind: "component",
		slug: "button",
		componentLibrarySlug: "acme-ui",
		componentSlug: "button",
		updatedAt: new Date("2026-01-03T00:00:00.000Z"),
	},
];
const findEntries = mock((filter: Record<string, unknown>) => {
	entryFilter = filter;
	return query(
		entryRows.filter((row) => !filter.kind || row.kind === filter.kind),
		entryCalls
	);
});
const countEntries = mock(async (filter: Record<string, unknown>) =>
	filter.kind === "tool" ? 90_001 : 2
);
// The sitemap also lists every publisher that has a published entry.
const distinctEntries = mock(async () => ["brand-1"]);
const findBrands = mock(() =>
	query(
		[{ slug: "atlas-labs", updatedAt: new Date("2026-01-02T00:00:00.000Z") }],
		{}
	)
);
const countBrands = mock(async () => 1);
const findProfiles = mock((filter: Record<string, unknown>) => {
	profileFilter = filter;
	return query([{ handle: "ada", updatedAt: undefined }], {});
});
const countProfiles = mock(async () => 4);
const findNews = mock((filter: Record<string, unknown>) => {
	newsFilter = filter;
	newsCalls = {};
	return query(
		[
			{
				_id: "news-1",
				postedAt: new Date("2026-01-01T00:00:00.000Z"),
				sourceName: "Wire",
				sourceUrl: "https://example.com/a",
				summary: "Summary",
				title: "Title",
			},
		],
		newsCalls
	);
});

mock.module("@updatenight/db", () => ({
	connectMongo: async () => undefined,
	Brand: { countDocuments: countBrands, find: findBrands },
	BuilderProfile: { countDocuments: countProfiles, find: findProfiles },
	Entry: {
		countDocuments: countEntries,
		distinct: distinctEntries,
		find: findEntries,
	},
	News: { find: findNews },
}));

const {
	NEWS_SITEMAP_WINDOW_MS,
	PART_ENTRY_FILTER,
	parseSitemapPage,
	recentNewsFilter,
	SITEMAP_PAGE_SIZE,
	seo,
} = await import("./seo.ts");

const PUBLIC_CACHE = "public, max-age=3600, s-maxage=3600";

beforeEach(() => {
	entryCalls = {};
	entryFilter = undefined;
	profileFilter = undefined;
});

describe("public SEO feeds", () => {
	it("serves the sitemap from published entries with a public cache header", async () => {
		const response = await seo.request("/sitemap.xml");

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(PUBLIC_CACHE);
		expect(entryFilter).toEqual({ status: "published" });
		const xml = await response.text();
		expect(xml).toContain("/tools/vector-atlas");
		expect(distinctEntries).toHaveBeenCalledWith("brandId", {
			status: "published",
		});
		expect(findBrands).toHaveBeenCalledWith({ _id: { $in: ["brand-1"] } });
		expect(xml).toContain("/publishers/atlas-labs");
	});

	it("serves the news feed from published news with only the feed fields", async () => {
		const response = await seo.request("/news.xml");

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(PUBLIC_CACHE);
		expect(newsFilter).toEqual({ status: "published" });
		expect(newsCalls.select?.split(" ").sort()).toEqual([
			"postedAt",
			"sourceName",
			"sourceUrl",
			"summary",
			"title",
		]);
		expect(await response.text()).toContain("<title>Title</title>");
	});
});

describe("sitemap JSON for the web host", () => {
	it("keeps the one-answer shape without a part", async () => {
		const response = await seo.request("/sitemap.json");
		const body = (await response.json()) as Record<string, unknown>;
		expect(Object.keys(body).sort()).toEqual(["entries", "publishers"]);
		expect(entryFilter).toEqual({ status: "published" });
	});

	it("counts the published URLs of every part", async () => {
		const response = await seo.request("/sitemap.json?part=index");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(PUBLIC_CACHE);
		expect(await response.json()).toEqual({
			pageSize: SITEMAP_PAGE_SIZE,
			counts: {
				tools: 90_001,
				skills: 2,
				mcp: 2,
				libraries: 2,
				components: 2,
				publishers: 1,
				people: 4,
			},
		});
		for (const filter of Object.values(PART_ENTRY_FILTER)) {
			expect(filter.status).toBe("published");
			expect(countEntries).toHaveBeenCalledWith(filter);
		}
		expect(countBrands).toHaveBeenCalledWith({ _id: { $in: ["brand-1"] } });
		expect(countProfiles).toHaveBeenCalledWith({ isPublic: true });
	});

	it("only takes components whose page URL can be built", () => {
		expect(PART_ENTRY_FILTER.components).toEqual({
			status: "published",
			kind: "component",
			componentLibrarySlug: { $nin: [null, ""] },
			componentSlug: { $nin: [null, ""] },
		});
	});

	it("serves one page of a part in a stable order", async () => {
		const response = await seo.request("/sitemap.json?part=components&page=1");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(PUBLIC_CACHE);
		expect(entryFilter).toEqual(PART_ENTRY_FILTER.components);
		expect(entryCalls).toMatchObject({
			sort: { _id: 1 },
			skip: SITEMAP_PAGE_SIZE,
			limit: SITEMAP_PAGE_SIZE,
		});
		expect(await response.json()).toEqual({
			part: "components",
			page: 1,
			pageSize: SITEMAP_PAGE_SIZE,
			items: [
				{
					path: "/libraries/acme-ui/button",
					lastmod: "2026-01-03T00:00:00.000Z",
					priority: "0.7",
				},
			],
		});
	});

	it("lists only public profiles for people", async () => {
		const response = await seo.request("/sitemap.json?part=people");
		expect(profileFilter).toEqual({ isPublic: true });
		const body = (await response.json()) as { items: { path: string }[] };
		expect(body.items.map((item) => item.path)).toEqual(["/people/ada"]);
	});

	it("refuses unknown parts and bad page numbers without a query", async () => {
		for (const url of [
			"/sitemap.json?part=drafts",
			"/sitemap.json?part=tools&page=-1",
			"/sitemap.json?part=tools&page=1.5",
			"/sitemap.json?part=tools&page=abc",
		]) {
			const response = await seo.request(url);
			expect(response.status).toBe(400);
		}
		expect(entryFilter).toBeUndefined();
	});

	it("serves published news of the last 48 hours for the news sitemap", async () => {
		const response = await seo.request("/sitemap.json?part=news");
		expect(response.status).toBe(200);
		expect(newsFilter?.status).toBe("published");
		expect(newsFilter?.postedAt).toBeDefined();
		expect(await response.json()).toEqual({
			items: [
				{
					id: "news-1",
					postedAt: "2026-01-01T00:00:00.000Z",
					title: "Title",
				},
			],
		});
	});

	it("bounds the news window to the 48 hours before now", () => {
		const now = new Date("2026-03-10T12:00:00.000Z");
		expect(recentNewsFilter(now)).toEqual({
			status: "published",
			postedAt: {
				$gte: new Date("2026-03-08T12:00:00.000Z"),
				$lte: now,
			},
		});
		expect(NEWS_SITEMAP_WINDOW_MS).toBe(48 * 60 * 60 * 1000);
	});

	it("reads page numbers as whole numbers from 0", () => {
		expect(parseSitemapPage(undefined)).toBe(0);
		expect(parseSitemapPage("3")).toBe(3);
		expect(parseSitemapPage("-1")).toBeNull();
		expect(parseSitemapPage("2.5")).toBeNull();
	});
});
