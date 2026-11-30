import { describe, expect, it, mock } from "bun:test";

let entryFilter: Record<string, unknown> | undefined;
let newsFilter: Record<string, unknown> | undefined;
let newsSelect: string | undefined;

const findEntries = mock((filter: Record<string, unknown>) => {
	entryFilter = filter;
	return {
		select: () => ({
			lean: async () => [
				{
					kind: "tool",
					slug: "vector-atlas",
					updatedAt: new Date("2026-01-01T00:00:00.000Z"),
				},
			],
		}),
	};
});
// The sitemap also lists every publisher that has a published entry.
const distinctEntries = mock(async () => ["brand-1"]);
const findBrands = mock(() => ({
	select: () => ({
		lean: async () => [
			{ slug: "atlas-labs", updatedAt: new Date("2026-01-02T00:00:00.000Z") },
		],
	}),
}));
const findNews = mock((filter: Record<string, unknown>) => {
	newsFilter = filter;
	const query = {
		sort: () => query,
		limit: () => query,
		select(value: string) {
			newsSelect = value;
			return query;
		},
		lean: async () => [
			{
				_id: "news-1",
				postedAt: new Date("2026-01-01T00:00:00.000Z"),
				sourceName: "Wire",
				sourceUrl: "https://example.com/a",
				summary: "Summary",
				title: "Title",
			},
		],
	};
	return query;
});

mock.module("@updatenight/db", () => ({
	connectMongo: async () => undefined,
	Brand: { find: findBrands },
	Entry: { distinct: distinctEntries, find: findEntries },
	News: { find: findNews },
}));

const { seo } = await import("./seo.ts");

describe("public SEO feeds", () => {
	it("serves the sitemap from published entries with a public cache header", async () => {
		const response = await seo.request("/sitemap.xml");

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(
			"public, max-age=3600, s-maxage=3600"
		);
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
		expect(response.headers.get("cache-control")).toBe(
			"public, max-age=3600, s-maxage=3600"
		);
		expect(newsFilter).toEqual({ status: "published" });
		expect(newsSelect?.split(" ").sort()).toEqual([
			"postedAt",
			"sourceName",
			"sourceUrl",
			"summary",
			"title",
		]);
		expect(await response.text()).toContain("<title>Title</title>");
	});
});
