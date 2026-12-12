import { describe, expect, test } from "bun:test";
import { itemsOf, sitemapCountsOf } from "./api-shape";
import { sitemapIds, toSitemapItems } from "./sitemap";

// The answer an older API gives to every /api/sitemap.json query.
const OLDER_API_ANSWER = {
	entries: [{ path: "/tools/alpha", priority: "0.8" }],
	publishers: [{ path: "/publishers/acme", priority: "0.6" }],
};

describe("itemsOf", () => {
	test("returns the items array of an answer", () => {
		const items = [{ path: "/tools/alpha", priority: "0.8" }];
		expect(itemsOf({ items, page: 0 })).toEqual(items);
	});

	test("an answer without items gives an empty list", () => {
		expect(itemsOf(OLDER_API_ANSWER)).toEqual([]);
		expect(itemsOf({ items: "not a list" })).toEqual([]);
		expect(itemsOf(null)).toEqual([]);
		expect(itemsOf([{ path: "/tools/alpha" }])).toEqual([]);
		expect(itemsOf("text")).toEqual([]);
	});
});

describe("sitemapCountsOf", () => {
	test("keeps whole counts of known parts", () => {
		expect(
			sitemapCountsOf({
				pageSize: 45_000,
				counts: { tools: 12, skills: 0, components: 90_001 },
			})
		).toEqual({ tools: 12, skills: 0, components: 90_001 });
	});

	test("drops unknown parts and counts that are not whole numbers of zero or more", () => {
		expect(
			sitemapCountsOf({
				counts: { tools: 3, drafts: 9, mcp: -1, skills: 1.5, libraries: "4" },
			})
		).toEqual({ tools: 3 });
	});

	test("an answer without counts is null, so the fallback ids are used", () => {
		expect(sitemapCountsOf(OLDER_API_ANSWER)).toBeNull();
		expect(sitemapCountsOf({ counts: null })).toBeNull();
		expect(sitemapCountsOf({ counts: [1, 2] })).toBeNull();
		expect(sitemapCountsOf(undefined)).toBeNull();
	});

	test("an older API answer still builds the fallback sitemap ids", () => {
		expect(
			sitemapIds(sitemapCountsOf(OLDER_API_ANSWER), {
				extraCount: 0,
				communityIndexable: false,
			})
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
});

describe("toSitemapItems with untrusted paths", () => {
	test("skips items whose path is not a string", () => {
		const paths = [
			{ path: "/tools/alpha", priority: "0.8" },
			{ path: 42, priority: "0.8" },
			{ priority: "0.8" },
		] as unknown as Parameters<typeof toSitemapItems>[0];
		expect(toSitemapItems(paths, "https://example.test")).toEqual([
			{
				url: "https://example.test/tools/alpha",
				lastModified: undefined,
				priority: 0.8,
			},
		]);
	});
});
