import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { DEFAULT_SITE_URL } from "@updatenight/env/site";

let entryFilter: Record<string, unknown> | undefined;
let newsFilter: Record<string, unknown> | undefined;
let profileFilter: Record<string, unknown> | undefined;

let entryCalls: QueryLog = {};
let newsCalls: QueryLog = {};

const entryRows = [
	{
		_id: "tool-1",
		kind: "tool",
		slug: "vector-atlas",
		updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	},
	...["button", "card"].map((name) => ({
		_id: name,
		kind: "component",
		slug: name,
		componentLibrarySlug: "acme-ui",
		componentSlug: name,
		updatedAt: new Date("2026-01-03T00:00:00.000Z"),
	})),
];
const findEntries = mock((filter: Record<string, unknown>) => {
	entryFilter = filter;
	const ids = (filter._id as { $in: unknown[] } | undefined)?.$in;
	return fakeQuery(
		entryRows.filter(
			(row) =>
				(!filter.kind || row.kind === filter.kind) &&
				(!ids || ids.includes(row._id))
		),
		entryCalls
	);
});
const countEntries = mock(async (filter: Record<string, unknown>) =>
	filter.kind === "tool" ? 90_001 : 2
);
// The sitemap also lists every publisher that has a published entry or a
// published news story. A test sets what each of the two lookups answers.
let makerIds: unknown[] = ["brand-1"];
let outletIds: unknown[] = [];
const distinctEntries = mock(async () => makerIds);
const distinctNews = mock(async () => outletIds);
const findBrands = mock((_filter: Record<string, unknown>) =>
	fakeQuery(
		[{ slug: "atlas-labs", updatedAt: new Date("2026-01-02T00:00:00.000Z") }],
		{}
	)
);
const countBrands = mock(async (_filter: Record<string, unknown>) => 1);
const findProfiles = mock((filter: Record<string, unknown>) => {
	profileFilter = filter;
	return fakeQuery([{ handle: "ada", updatedAt: undefined }], {});
});
const countProfiles = mock(async () => 4);
const countNews = mock(async (_filter: Record<string, unknown>) => 2500);
// The story of the news feed. A test sets the parts it is about.
let story = { sourceUrl: "https://example.com/a", title: "Title" };
const findNews = mock((filter: Record<string, unknown>) => {
	newsFilter = filter;
	newsCalls = {};
	return fakeQuery(
		[
			{
				_id: "news-1",
				postedAt: new Date("2026-01-01T00:00:00.000Z"),
				updatedAt: new Date("2026-01-02T00:00:00.000Z"),
				sourceName: "Wire",
				summary: "Summary",
				...story,
			},
		],
		newsCalls
	);
});

const findArticles = mock((_filter: Record<string, unknown>) =>
	fakeQuery(
		[
			{
				_id: "cc0000000000000000000001",
				article: { editedAt: new Date("2026-02-02T00:00:00.000Z") },
				createdAt: new Date("2026-02-01T00:00:00.000Z"),
			},
			{
				_id: "cc0000000000000000000002",
				article: { editedAt: null },
				createdAt: new Date("2026-02-01T00:00:00.000Z"),
			},
		],
		{}
	)
);
const countArticles = mock(async (_filter: Record<string, unknown>) => 2);

mock.module("@updatenight/db", () => ({
	connectMongo: async () => undefined,
	Brand: { countDocuments: countBrands, find: findBrands },
	BuilderProfile: { countDocuments: countProfiles, find: findProfiles },
	CommunityPost: { countDocuments: countArticles, find: findArticles },
	Entry: {
		countDocuments: countEntries,
		distinct: distinctEntries,
		find: findEntries,
	},
	News: { countDocuments: countNews, distinct: distinctNews, find: findNews },
}));

// The button has enough to show; the card is a thin page.
mock.module("../lib/indexable-components.ts", () => ({
	indexableComponents: async () => new Set(["button"]),
}));

const {
	NEWS_SITEMAP_LIMIT,
	NEWS_SITEMAP_WINDOW_MS,
	newsItemSitemapPath,
	PART_ENTRY_FILTER,
	PUBLISHED_NEWS_FILTER,
	parseSitemapPage,
	recentNewsFilter,
	SITEMAP_PAGE_SIZE,
	seo,
} = await import("./seo.ts");

const LISTED_COMPONENTS = {
	...PART_ENTRY_FILTER.components,
	_id: { $in: ["button"] },
};
const PUBLIC_CACHE = "public, max-age=3600, s-maxage=3600";

beforeEach(() => {
	makerIds = ["brand-1"];
	outletIds = [];
	distinctNews.mockClear();
	findBrands.mockClear();
	countBrands.mockClear();
	entryCalls = {};
	entryFilter = undefined;
	profileFilter = undefined;
	story = { sourceUrl: "https://example.com/a", title: "Title" };
});

describe("public SEO feeds", () => {
	it("serves the sitemap from published entries with a public cache header", async () => {
		const response = await seo.request("/sitemap.xml");

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(PUBLIC_CACHE);
		expect(entryFilter).toEqual({ status: "published" });
		const xml = await response.text();
		expect(xml).toContain("/tools/vector-atlas");
		expect(xml).toContain("/libraries/acme-ui/button");
		expect(xml).not.toContain("/libraries/acme-ui/card");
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
		const xml = await response.text();
		expect(xml).toContain("<title>Title</title>");
		// The feed is as old as its newest story, not as the request.
		expect(xml.match(/<updated>[^<]*/g)).toEqual([
			"<updated>2026-01-01T00:00:00.000Z",
			"<updated>2026-01-01T00:00:00.000Z",
		]);
	});

	it("keeps the query of a story link and leaves out control characters", async () => {
		story = { sourceUrl: "https://example.com/watch?v=abc", title: "A\u0007B" };
		const xml = await (await seo.request("/news.xml")).text();

		expect(xml).toContain(
			'<link href="https://example.com/watch?v=abc&amp;ref=updatenight"/>'
		);
		expect(xml).toContain("<title>AB</title>");
	});
});

describe("publishers in the sitemap", () => {
	const BOTH = { _id: { $in: ["brand-1", "outlet-1", "outlet-2"] } };

	beforeEach(() => {
		// brand-1 makes a tool and publishes news; the outlets have only stories.
		makerIds = ["brand-1"];
		outletIds = ["outlet-1", "brand-1", "outlet-2"];
	});

	it("lists the outlets that have only published stories, each publisher once", async () => {
		for (const path of ["/sitemap.xml", "/sitemap.json"]) {
			findBrands.mockClear();
			const response = await seo.request(path);

			expect(response.status).toBe(200);
			expect(findBrands.mock.calls).toEqual([[BOTH]]);
		}
		expect(distinctNews).toHaveBeenCalledWith("brandId", {
			status: "published",
		});
		expect(distinctEntries).toHaveBeenCalledWith("brandId", {
			status: "published",
		});
	});

	it("counts and pages the publishers part by the same publishers", async () => {
		const index = await seo.request("/sitemap.json?part=index");
		const part = await seo.request("/sitemap.json?part=publishers");

		expect(index.status).toBe(200);
		expect(countBrands.mock.calls).toEqual([[BOTH]]);
		expect(findBrands.mock.calls).toEqual([[BOTH]]);
		expect(await part.json()).toMatchObject({
			part: "publishers",
			items: [{ path: "/publishers/atlas-labs", priority: "0.5" }],
		});
	});

	it("matches ids by their text and skips stories without an outlet", async () => {
		makerIds = [{ toString: () => "brand-1" }, null];
		outletIds = [null, "brand-1", undefined, { toString: () => "outlet-1" }];

		await seo.request("/sitemap.json?part=publishers");

		const filter = findBrands.mock.calls[0]?.[0] as {
			_id: { $in: unknown[] };
		};
		expect(filter._id.$in.map(String)).toEqual(["brand-1", "outlet-1"]);
	});

	it("lists no publisher when nothing is published", async () => {
		makerIds = [];
		outletIds = [];

		await seo.request("/sitemap.json?part=index");

		expect(countBrands.mock.calls).toEqual([[{ _id: { $in: [] } }]]);
	});
});

describe("sitemap JSON for the web host", () => {
	it("keeps the one-answer shape without a part", async () => {
		const response = await seo.request("/sitemap.json");
		const body = (await response.json()) as Record<string, unknown>;
		expect(Object.keys(body).sort()).toEqual(["entries", "publishers"]);
		expect(entryFilter).toEqual({ status: "published" });
	});

	it("lists the articles anyone may read, with the day of the last edit", async () => {
		const response = await seo.request("/sitemap.json?part=articles");
		expect(findArticles.mock.calls.at(-1)?.[0]).toEqual({
			article: { $ne: null },
			deletedAt: null,
			ownerPublic: true,
			status: "published",
		});
		expect(await response.json()).toMatchObject({
			items: [
				{
					lastmod: "2026-02-02T00:00:00.000Z",
					path: "/articles/cc0000000000000000000001",
				},
				{
					lastmod: "2026-02-01T00:00:00.000Z",
					path: "/articles/cc0000000000000000000002",
				},
			],
			part: "articles",
		});
	});

	it("counts the published URLs of every part", async () => {
		const response = await seo.request("/sitemap.json?part=index");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(PUBLIC_CACHE);
		expect(await response.json()).toEqual({
			pageSize: SITEMAP_PAGE_SIZE,
			counts: {
				articles: 2,
				tools: 90_001,
				skills: 2,
				mcp: 2,
				libraries: 2,
				components: 2,
				publishers: 1,
				news: 2500,
				people: 4,
			},
		});
		expect(countNews).toHaveBeenCalledWith({ status: "published" });
		const { components: _, ...others } = PART_ENTRY_FILTER;
		for (const filter of [...Object.values(others), LISTED_COMPONENTS]) {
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
		expect(entryFilter).toEqual(LISTED_COMPONENTS);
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
		expect(newsCalls).toMatchObject({
			sort: { postedAt: -1 },
			limit: NEWS_SITEMAP_LIMIT,
		});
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

	it("pages every published story's own page for the sitemap index", async () => {
		const response = await seo.request("/sitemap.json?part=news&page=1");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(PUBLIC_CACHE);
		expect(newsFilter).toEqual({ status: "published" });
		expect(newsCalls).toMatchObject({
			sort: { _id: 1 },
			skip: SITEMAP_PAGE_SIZE,
			limit: SITEMAP_PAGE_SIZE,
		});
		expect(await response.json()).toEqual({
			part: "news",
			page: 1,
			pageSize: SITEMAP_PAGE_SIZE,
			items: [
				{
					path: "/news/news-1",
					lastmod: "2026-01-02T00:00:00.000Z",
					priority: "0.5",
				},
			],
		});
	});

	it("lists the same stories the story page answers for", () => {
		expect(PUBLISHED_NEWS_FILTER).toEqual({ status: "published" });
	});

	it("dates a story's URL by its last change, else its posting", () => {
		const postedAt = new Date("2026-03-01T00:00:00.000Z");
		expect(newsItemSitemapPath({ _id: "abc", postedAt })).toEqual({
			path: "/news/abc",
			lastmod: "2026-03-01T00:00:00.000Z",
			priority: "0.5",
		});
		expect(newsItemSitemapPath({ _id: "a b" }).lastmod).toBeUndefined();
		expect(newsItemSitemapPath({ _id: "a b" }).path).toBe("/news/a%20b");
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

describe("the site address in the SEO files", () => {
	async function withSiteUrl(
		value: string | undefined,
		read: () => Promise<string>
	): Promise<string> {
		const saved = process.env.SITE_URL;
		if (value === undefined) {
			delete process.env.SITE_URL;
		} else {
			process.env.SITE_URL = value;
		}
		try {
			return await read();
		} finally {
			if (saved === undefined) {
				delete process.env.SITE_URL;
			} else {
				process.env.SITE_URL = saved;
			}
		}
	}

	it("names the default address while SITE_URL is not set", async () => {
		const robots = await withSiteUrl(undefined, async () =>
			(await seo.request("/robots.txt")).text()
		);
		expect(robots).toContain(`Sitemap: ${DEFAULT_SITE_URL}/sitemap.xml`);
	});

	it("follows SITE_URL in the robots file, the sitemap and the news feed", async () => {
		const site = "https://updatenight.com";
		const robots = await withSiteUrl(`${site}/`, async () =>
			(await seo.request("/robots.txt")).text()
		);
		expect(robots).toContain(`Sitemap: ${site}/sitemap.xml`);
		const sitemap = await withSiteUrl(site, async () =>
			(await seo.request("/sitemap.xml")).text()
		);
		expect(sitemap).toContain(`<loc>${site}/tools/vector-atlas</loc>`);
		expect(sitemap).not.toContain(DEFAULT_SITE_URL);
		const feed = await withSiteUrl(site, async () =>
			(await seo.request("/news.xml")).text()
		);
		expect(feed).toContain(site);
		expect(feed).not.toContain(DEFAULT_SITE_URL);
	});
});
