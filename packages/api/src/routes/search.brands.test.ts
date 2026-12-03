import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	brandQueries,
	entry,
	findBrands,
	findCalls,
	type Row,
	resetSearchFixtures,
	restoreSearchFixtures,
	type SearchAnswer,
	semanticSearch,
	stubs,
	visitorSearch,
	withoutProvider,
} from "./search.fixtures.ts";

// The maker of each found entry, in both modes of the search: the shape of
// the entry lists, found with one publisher query per answer.

beforeEach(resetSearchFixtures);
afterEach(restoreSearchFixtures);

const ACME = {
	_id: "brand-acme",
	logo: "https://cdn.example.test/acme.png",
	name: "Acme",
	slug: "acme",
	verified: true,
};
const BOLT = { _id: "brand-bolt", name: "Bolt", slug: "bolt" };
const BOLT_SHOWN = { ...BOLT, verified: false };

function found(id: string, brandId?: string): Row {
	return {
		...entry,
		_id: { toString: () => id },
		...(brandId ? { brandId } : {}),
	};
}

function threeMakersAndOneWithout(): Row[] {
	return [
		found("entry-1", "brand-acme"),
		found("entry-2", "brand-bolt"),
		found("entry-3", "brand-acme"),
		found("entry-4"),
	];
}

async function searched(): Promise<Row[]> {
	const response = await visitorSearch();
	expect(response.status).toBe(200);
	return ((await response.json()) as SearchAnswer).items;
}

function expectOneQueryForBothMakers() {
	expect(brandQueries).toEqual([
		{
			filter: { _id: { $in: ["brand-acme", "brand-bolt"] } },
			select: "name slug logo verified",
		},
	]);
}

describe("the maker of each entry found by keyword", () => {
	beforeEach(() => {
		withoutProvider();
		stubs.brands = [ACME, BOLT];
	});

	it("gives every found entry its brand with one publisher query", async () => {
		stubs.textRows = threeMakersAndOneWithout();

		const items = await searched();

		expect(items.map((item) => [item._id, item.brandId, item.brand])).toEqual([
			["entry-1", "brand-acme", ACME],
			["entry-2", "brand-bolt", BOLT_SHOWN],
			["entry-3", "brand-acme", ACME],
			["entry-4", undefined, undefined],
		]);
		expectOneQueryForBothMakers();
		// The entry lookup reads the reference the maker lookup needs.
		expect(findCalls[0]?.projection?.brandId).toBe(1);
	});

	it("carries the maker when the answer comes from the names", async () => {
		stubs.prefixRows = threeMakersAndOneWithout();

		const items = await searched();

		expect(items.map((item) => item.brand)).toEqual([
			ACME,
			BOLT_SHOWN,
			ACME,
			undefined,
		]);
		expectOneQueryForBothMakers();
	});

	it("runs no publisher query when nothing found has a maker", async () => {
		stubs.textRows = [found("entry-1"), found("entry-2")];

		const items = await searched();

		expect(items).toHaveLength(2);
		expect(JSON.stringify(items)).not.toContain("brand");
		expect(findBrands).not.toHaveBeenCalled();
	});

	it("runs no publisher query when nothing is found", async () => {
		expect(await searched()).toEqual([]);
		expect(findBrands).not.toHaveBeenCalled();
	});

	it("answers an entry without a brand when its publisher is gone", async () => {
		stubs.textRows = [found("entry-1", "brand-gone")];

		const [item] = await searched();

		expect(item?.brandId).toBe("brand-gone");
		expect(item).not.toHaveProperty("brand");
	});

	it("sends only the public fields of the publisher", async () => {
		stubs.textRows = [found("entry-1", "brand-acme")];
		stubs.brands = [
			{ ...ACME, orgId: "org-private", outletKey: "acme.example.test" },
		];

		const [item] = await searched();

		expect(Object.keys(item?.brand as Row).sort()).toEqual([
			"_id",
			"logo",
			"name",
			"slug",
			"verified",
		]);
	});
});

describe("the maker of each entry found by meaning", () => {
	it("gives every found entry its brand with one publisher query", async () => {
		stubs.brands = [ACME, BOLT];
		stubs.resultEntries = threeMakersAndOneWithout();
		semanticSearch.mockImplementation(async () => [
			{ entryId: "entry-2", score: 0.9 },
			{ entryId: "entry-1", score: 0.8 },
			{ entryId: "entry-4", score: 0.7 },
			{ entryId: "entry-3", score: 0.6 },
		]);

		const response = await visitorSearch();
		const answer = (await response.json()) as SearchAnswer;

		expect(answer.mode).toBe("semantic");
		expect(answer.items.map((item) => [item._id, item.brand])).toEqual([
			["entry-2", BOLT_SHOWN],
			["entry-1", ACME],
			["entry-4", undefined],
			["entry-3", ACME],
		]);
		expect(brandQueries).toHaveLength(1);
		expect(brandQueries[0]?.select).toBe("name slug logo verified");
		expect(findCalls[0]?.projection?.brandId).toBe(1);
	});

	it("runs no publisher query when nothing found has a maker", async () => {
		const response = await visitorSearch();
		const answer = (await response.json()) as SearchAnswer;

		expect(answer.items).toHaveLength(1);
		expect(answer.items[0]).not.toHaveProperty("brand");
		expect(findBrands).not.toHaveBeenCalled();
	});
});
