import { describe, expect, test } from "bun:test";
import { ADS_ENABLED } from "../ads-flag";
import {
	buildNewsSitemapXml,
	NEWS_ITEM_PATH,
	NEWS_SITEMAP_LIMIT,
	newsSitemapArticles,
} from "./news-sitemap";
import {
	buildSitemapIndexXml,
	extraSitemapPaths,
	parseSitemapId,
	STATIC_SITEMAP_PATHS,
	sitemapIds,
	staticSitemapPaths,
	toSitemapItems,
} from "./sitemap";
import { escapeXml } from "./xml";

const SITE = "https://example.test";
const NOW = new Date("2026-03-10T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;

function hoursAgo(hours: number): string {
	return new Date(NOW.getTime() - hours * HOUR).toISOString();
}

describe("sitemap ids", () => {
	test("one file per page of each part with URLs, empty parts left out", () => {
		const ids = sitemapIds(
			{ tools: 5, skills: 0, mcp: 3, libraries: 2, components: 7 },
			{ pageSize: 3, extraCount: 0, communityIndexable: false }
		);
		expect(ids).toEqual([
			"static",
			"tools-0",
			"tools-1",
			"mcp-0",
			"libraries-0",
			"components-0",
			"components-1",
			"components-2",
		]);
	});

	test("people are listed only while community pages are indexable", () => {
		const counts = { people: 2 };
		expect(
			sitemapIds(counts, { communityIndexable: false, extraCount: 0 })
		).toEqual(["static"]);
		expect(
			sitemapIds(counts, { communityIndexable: true, extraCount: 0 })
		).toEqual(["static", "people-0"]);
	});

	test("programmatic pages of SITEMAP_EXTRA get their own files", () => {
		expect(sitemapIds({}, { extraCount: 4, pageSize: 3 })).toEqual([
			"static",
			"extra-0",
			"extra-1",
		]);
	});

	test("without counts (API down) every always-on part keeps its first file", () => {
		expect(
			sitemapIds(null, { communityIndexable: false, extraCount: 0 })
		).toEqual([
			"static",
			"tools-0",
			"skills-0",
			"mcp-0",
			"libraries-0",
			"components-0",
			"publishers-0",
		]);
	});

	test("every id it makes parses back to its part and page", () => {
		expect(parseSitemapId("static")).toEqual({ kind: "static" });
		expect(parseSitemapId("tools-2")).toEqual({
			kind: "part",
			part: "tools",
			page: 2,
		});
		expect(parseSitemapId("extra-0")).toEqual({ kind: "extra", page: 0 });
		expect(parseSitemapId("drafts-0")).toBeNull();
		expect(parseSitemapId("tools")).toBeNull();
		expect(parseSitemapId("tools--1")).toBeNull();
		expect(parseSitemapId("../tools-0")).toBeNull();
	});

	test("stays under 45,000 URLs a file", () => {
		const ids = sitemapIds(
			{ components: 90_001 },
			{ extraCount: 0, communityIndexable: false }
		);
		expect(ids.filter((id) => id.startsWith("components-"))).toEqual([
			"components-0",
			"components-1",
			"components-2",
		]);
	});
});

describe("sitemap items", () => {
	test("absolute URLs, the root without a trailing slash, real dates only", () => {
		const items = toSitemapItems(
			[
				{ path: "/", priority: "1.0" },
				{
					path: "/tools/vector-atlas",
					priority: "0.6",
					lastmod: "2026-01-01T00:00:00.000Z",
				},
				{ path: "/mcp/bad-date", priority: "0.6", lastmod: "not a date" },
				{ path: "https://elsewhere.test/x", priority: "0.6" },
			],
			SITE
		);
		expect(items).toEqual([
			{ url: SITE, lastModified: undefined, priority: 1 },
			{
				url: `${SITE}/tools/vector-atlas`,
				lastModified: "2026-01-01T00:00:00.000Z",
				priority: 0.6,
			},
			{ url: `${SITE}/mcp/bad-date`, lastModified: undefined, priority: 0.6 },
		]);
	});

	test("static part holds the indexable pages and no private ones", () => {
		const paths = STATIC_SITEMAP_PATHS.map((item) => item.path);
		expect(paths).toContain("/");
		expect(paths).toContain("/directory");
		// The advertising plans follow the flag of this build (off by default).
		expect(paths.includes("/advertise")).toBe(ADS_ENABLED);
		for (const path of ["/search", "/admin", "/account", "/login", "/ai"]) {
			expect(paths).not.toContain(path);
		}
	});

	test("the advertising plans are listed only while their flag is on", () => {
		const off = staticSitemapPaths(false).map((item) => item.path);
		const on = staticSitemapPaths(true).map((item) => item.path);
		expect(off).not.toContain("/advertise");
		expect(on).toContain("/advertise");
		// Nothing else changes with the flag.
		expect(on.filter((path) => path !== "/advertise")).toEqual(off);
	});

	test("SITEMAP_EXTRA entries keep their date and priority, paged", () => {
		const extra = [
			{ path: "/a", lastModified: "2026-01-01", priority: 0.8 },
			{ path: "/b" },
			{ path: "/c" },
		];
		expect(extraSitemapPaths(extra, 0, 2)).toEqual([
			{ path: "/a", lastmod: "2026-01-01", priority: "0.8" },
			{ path: "/b", lastmod: undefined, priority: "0.6" },
		]);
		expect(extraSitemapPaths(extra, 1, 2)).toEqual([
			{ path: "/c", lastmod: undefined, priority: "0.6" },
		]);
	});

	test("the index lists every sitemap file under /sitemap/<id>.xml", () => {
		const xml = buildSitemapIndexXml(SITE, ["static", "tools-0"]);
		expect(xml).toContain(
			'<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
		);
		expect(xml).toContain(`<loc>${SITE}/sitemap/static.xml</loc>`);
		expect(xml).toContain(`<loc>${SITE}/sitemap/tools-0.xml</loc>`);
		expect(xml.match(/<sitemap>/g)).toHaveLength(2);
	});
});

describe("Google News sitemap", () => {
	const items = [
		{ id: "old", postedAt: hoursAgo(49), title: "Too old" },
		{ id: "new", postedAt: hoursAgo(1), title: "Fresh <story> & more" },
		{ id: "future", postedAt: hoursAgo(-2), title: "Not yet" },
		{ id: "mid", postedAt: hoursAgo(30), title: "Yesterday" },
		{ id: "blank", postedAt: hoursAgo(2), title: "  " },
	];
	const pathFor = (id: string) => `/news/${id}`;

	test("keeps the last 48 hours, newest first, never future or untitled items", () => {
		const articles = newsSitemapArticles(items, NOW, pathFor);
		expect(articles.map((article) => article.path)).toEqual([
			"/news/new",
			"/news/mid",
		]);
		expect(articles[0]?.publishedAt).toBe(hoursAgo(1));
	});

	test("is empty while news items have no page on the site", () => {
		expect(NEWS_ITEM_PATH).toBeNull();
		expect(newsSitemapArticles(items, NOW, NEWS_ITEM_PATH)).toEqual([]);
		const xml = buildNewsSitemapXml(SITE, []);
		expect(xml).toContain("<urlset");
		expect(xml).not.toContain("<url>");
	});

	test("caps at 1,000 articles", () => {
		const many = Array.from({ length: NEWS_SITEMAP_LIMIT + 5 }, (_, i) => ({
			id: String(i),
			postedAt: hoursAgo(1),
			title: `Story ${i}`,
		}));
		expect(newsSitemapArticles(many, NOW, pathFor)).toHaveLength(
			NEWS_SITEMAP_LIMIT
		);
	});

	test("writes the news tags with escaped titles", () => {
		const xml = buildNewsSitemapXml(
			SITE,
			newsSitemapArticles(items, NOW, pathFor)
		);
		expect(xml).toContain(
			'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"'
		);
		expect(xml).toContain(`<loc>${SITE}/news/new</loc>`);
		expect(xml).toContain("<news:name>Update Night</news:name>");
		expect(xml).toContain("<news:language>en</news:language>");
		expect(xml).toContain(
			`<news:publication_date>${hoursAgo(1)}</news:publication_date>`
		);
		expect(xml).toContain(
			"<news:title>Fresh &lt;story&gt; &amp; more</news:title>"
		);
	});
});

describe("XML escaping", () => {
	test("escapes markup and quotes and drops characters XML forbids", () => {
		expect(escapeXml(`a & b < c > d "e" 'f'`)).toBe(
			"a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;"
		);
		expect(escapeXml("bell\u0007 tab\t line\n")).toBe("bell tab\t line\n");
		expect(escapeXml("café \u{1F680}")).toBe("café \u{1F680}");
	});
});
