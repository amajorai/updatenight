import { describe, expect, test } from "bun:test";
import { assertWellFormedXml } from "../../testing/well-formed-xml";
import { ADS_ENABLED } from "../ads-flag";
import { newsItemPath } from "../news";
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

	test("articles are listed only while community pages are indexable", () => {
		const counts = { articles: 2 };
		expect(
			sitemapIds(counts, { communityIndexable: false, extraCount: 0 })
		).toEqual(["static"]);
		expect(
			sitemapIds(counts, { communityIndexable: true, extraCount: 0 })
		).toEqual(["static", "articles-0"]);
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
			"news-0",
		]);
	});

	test("news item pages get their own files, paged like the other parts", () => {
		expect(
			sitemapIds(
				{ tools: 1, publishers: 1, news: 7 },
				{ pageSize: 3, extraCount: 0, communityIndexable: false }
			)
		).toEqual([
			"static",
			"tools-0",
			"publishers-0",
			"news-0",
			"news-1",
			"news-2",
		]);
		expect(
			sitemapIds({ news: 2500 }, { extraCount: 0, communityIndexable: false })
		).toEqual(["static", "news-0"]);
	});

	test("news files are left out while news pages are not indexable", () => {
		const options = { extraCount: 0, newsIndexable: false };
		expect(sitemapIds({ news: 2500 }, options)).toEqual(["static"]);
		expect(sitemapIds(null, options)).not.toContain("news-0");
	});

	test("every id it makes parses back to its part and page", () => {
		expect(parseSitemapId("static")).toEqual({ kind: "static" });
		expect(parseSitemapId("tools-2")).toEqual({
			kind: "part",
			part: "tools",
			page: 2,
		});
		expect(parseSitemapId("extra-0")).toEqual({ kind: "extra", page: 0 });
		expect(parseSitemapId("news-1")).toEqual({
			kind: "part",
			part: "news",
			page: 1,
		});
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
		expect(paths).toContain("/directory?type=agents");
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

	test("community sections are listed only while they are open", () => {
		const sections = ["/stacks", "/projects", "/talent", "/events", "/jobs"];
		const closed = staticSitemapPaths(false).map((item) => item.path);
		const open = staticSitemapPaths(false, sections).map((item) => item.path);
		for (const path of sections) {
			expect(closed).not.toContain(path);
			expect(open).toContain(path);
		}
		// Nothing else changes with them.
		expect(open.filter((path) => !sections.includes(path))).toEqual(closed);
		const some = staticSitemapPaths(false, ["/stacks", "/events"]).map(
			(item) => item.path
		);
		expect(some).toContain("/stacks");
		expect(some).toContain("/events");
		expect(some).not.toContain("/projects");
		expect(some).not.toContain("/talent");
		expect(STATIC_SITEMAP_PATHS).toEqual(staticSitemapPaths(ADS_ENABLED, []));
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

	test("lists each story's own page on the site", () => {
		expect(NEWS_ITEM_PATH).toBe(newsItemPath);
		const articles = newsSitemapArticles(items, NOW, NEWS_ITEM_PATH);
		expect(articles.map((article) => article.path)).toEqual([
			"/news/new",
			"/news/mid",
		]);
	});

	test("is empty only when news items have no page on the site", () => {
		expect(newsSitemapArticles(items, NOW, null)).toEqual([]);
		const xml = buildNewsSitemapXml(SITE, []);
		expect(xml).toContain("<urlset");
		expect(xml).not.toContain("<url>");
		assertWellFormedXml(xml);
	});

	test("lists nothing older than 48 hours, even after a quiet two days", () => {
		const quiet = [
			{ id: "edge", postedAt: hoursAgo(48), title: "Just in" },
			{ id: "days", postedAt: hoursAgo(72), title: "Three days ago" },
			{ id: "week", postedAt: hoursAgo(24 * 7), title: "Last week" },
		];
		expect(
			newsSitemapArticles(quiet, NOW, pathFor).map((article) => article.path)
		).toEqual(["/news/edge"]);
		expect(newsSitemapArticles(quiet.slice(1), NOW, pathFor)).toEqual([]);
	});

	test("skips items without an id, a date or a title", () => {
		const odd: unknown[] = [
			null,
			"story",
			{ id: "", postedAt: hoursAgo(1), title: "No id" },
			{ id: "no-date", title: "No date" },
			{ id: "bad-date", postedAt: "yesterday", title: "Bad date" },
			{ id: "no-title", postedAt: hoursAgo(1) },
			{ id: "ok", postedAt: hoursAgo(3), title: " Kept " },
		];
		expect(newsSitemapArticles(odd, NOW, pathFor)).toEqual([
			{ path: "/news/ok", publishedAt: hoursAgo(3), title: "Kept" },
		]);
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
		assertWellFormedXml(xml);
	});

	test("stays well-formed XML whatever the titles hold", () => {
		const titles = [
			`Quotes "double" and 'single'`,
			"Tags <b>bold</b> & </news:title> tricks",
			"Control\u0007 chars\u001b and \u{1F680} emoji",
			"&amp; already escaped &#38;",
		];
		const xml = buildNewsSitemapXml(
			SITE,
			titles.map((title, i) => ({
				path: `/news/${i}?a=1&b=2`,
				publishedAt: hoursAgo(i + 1),
				title,
			}))
		);
		assertWellFormedXml(xml);
		expect(xml.match(/<url>/g)).toHaveLength(titles.length);
		expect(xml).toContain(`<loc>${SITE}/news/0?a=1&amp;b=2</loc>`);
	});

	test("the XML check catches broken documents", () => {
		expect(() => assertWellFormedXml("<urlset></urlset>")).toThrow();
		expect(() =>
			assertWellFormedXml('<?xml version="1.0"?>\n<a><b></a></b>')
		).toThrow();
		expect(() =>
			assertWellFormedXml('<?xml version="1.0"?>\n<a>x & y</a>')
		).toThrow();
		expect(() =>
			assertWellFormedXml('<?xml version="1.0"?>\n<a></a><b></b>')
		).toThrow();
		expect(() =>
			assertWellFormedXml('<?xml version="1.0"?>\n<a x="1" x="2"></a>')
		).toThrow();
		expect(() =>
			assertWellFormedXml('<?xml version="1.0"?>\n<a>\u0001</a>')
		).toThrow();
		expect(() => assertWellFormedXml('<?xml version="1.0"?>\n<a>')).toThrow();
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
