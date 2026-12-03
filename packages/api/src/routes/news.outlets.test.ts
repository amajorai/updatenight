import { beforeEach, describe, expect, it } from "bun:test";
import {
	brandQueries,
	findBrands,
	news,
	type Row,
	resetNewsFixtures,
	stubs,
} from "./news.fixtures.ts";

// The outlet of each story in the public news list and search: the profile
// of its publisher, found with one query per page, and never its reference.

beforeEach(resetNewsFixtures);

const TECHCRUNCH = {
	_id: "brand-tc",
	logo: "https://cdn.example.test/tc.png",
	name: "TechCrunch",
	slug: "techcrunch",
};
const VERGE = { _id: "brand-verge", name: "The Verge", slug: "the-verge" };

function storiesOfTwoOutlets(): Row[] {
	return [
		{ _id: "news-1", title: "First", brandId: "brand-tc" },
		{ _id: "news-2", title: "Second", brandId: "brand-verge" },
		{ _id: "news-3", title: "Third", brandId: "brand-tc" },
		{ _id: "news-4", title: "Fourth" },
	];
}

async function items(path: string): Promise<Row[]> {
	const response = await news.request(path);
	expect(response.status).toBe(200);
	return ((await response.json()) as { items: Row[] }).items;
}

describe("outlets in the public news list", () => {
	it("gives each story the profile of its outlet with one publisher query", async () => {
		stubs.newsItems = storiesOfTwoOutlets();
		stubs.brands = [TECHCRUNCH, VERGE];

		expect(await items("/")).toEqual([
			{
				_id: "news-1",
				title: "First",
				outlet: {
					slug: "techcrunch",
					name: "TechCrunch",
					logo: "https://cdn.example.test/tc.png",
				},
			},
			{
				_id: "news-2",
				title: "Second",
				outlet: { slug: "the-verge", name: "The Verge" },
			},
			{
				_id: "news-3",
				title: "Third",
				outlet: {
					slug: "techcrunch",
					name: "TechCrunch",
					logo: "https://cdn.example.test/tc.png",
				},
			},
			{ _id: "news-4", title: "Fourth" },
		]);
		// One query for the page, each publisher asked for once.
		expect(brandQueries).toEqual([
			{
				filter: { _id: { $in: ["brand-tc", "brand-verge"] } },
				select: "name slug logo",
			},
		]);
	});

	it("runs no publisher query when no story on the page has an outlet", async () => {
		stubs.newsItems = [
			{ _id: "news-1", title: "First" },
			{ _id: "news-2", title: "Second", brandId: null },
		];

		for (const path of ["/", "/?fields=full", "/?q=release"]) {
			expect(await items(path)).toEqual([
				{ _id: "news-1", title: "First" },
				{ _id: "news-2", title: "Second" },
			]);
		}
		expect(findBrands).not.toHaveBeenCalled();
	});

	it("answers a story without an outlet when its publisher is gone", async () => {
		stubs.newsItems = [
			{ _id: "news-1", title: "First", brandId: "brand-gone" },
		];
		stubs.brands = [TECHCRUNCH];

		expect(await items("/")).toEqual([{ _id: "news-1", title: "First" }]);
	});

	it("sends only the public fields of the publisher", async () => {
		stubs.newsItems = [{ _id: "news-1", title: "First", brandId: "brand-tc" }];
		stubs.brands = [
			{
				...TECHCRUNCH,
				createdFrom: "news",
				orgId: "org-private",
				outletKey: "techcrunch.com",
				verified: true,
				website: "https://techcrunch.com",
			},
		];

		const [story] = await items("/");

		expect(Object.keys(story?.outlet as Row).sort()).toEqual([
			"logo",
			"name",
			"slug",
		]);
	});

	// The last column is what the text index finds: with nothing there, the
	// search answers from the titles.
	it.each([
		["the list", "/", 0],
		["the list with every field", "/?fields=full", 0],
		["the text search", "/?q=release", 4],
		["the title search", "/?q=release", 0],
	])("never sends the outlet reference in %s", async (_name, path, textTotal) => {
		stubs.newsItems = storiesOfTwoOutlets();
		stubs.brands = [TECHCRUNCH];
		stubs.textTotal = textTotal;
		stubs.titleTotal = 4;

		const found = await items(path);

		expect(found).toHaveLength(4);
		expect(JSON.stringify(found)).not.toContain("brandId");
		expect(JSON.stringify(found)).not.toContain("brand-tc");
		expect(found[0]?.outlet).toEqual({
			slug: "techcrunch",
			name: "TechCrunch",
			logo: "https://cdn.example.test/tc.png",
		});
		// The publisher of the second story is gone, so it has no outlet.
		expect(found[1]).toEqual({ _id: "news-2", title: "Second" });
		expect(findBrands).toHaveBeenCalledTimes(1);
	});
});
