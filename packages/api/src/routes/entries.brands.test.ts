import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";

// The maker of each entry in the catalog list and in the detail: the shape,
// and one publisher query for a page however many entries it has.

type Row = Record<string, unknown>;

let listItems: Row[] = [];
let sponsorItems: Row[] = [];
let detailEntry: Row | null = null;
let storedBrands: Row[] = [];
let libraryStats: Row[] = [];
let listLog: QueryLog = {};
let brandQueries: { filter: Row; select?: string }[] = [];
let detailBrandLog: QueryLog = {};

const findEntries = mock((filter: Row) =>
	"categorySponsorUntil" in filter
		? fakeQuery(() => sponsorItems, {})
		: fakeQuery(() => listItems, listLog)
);
const findBrands = mock((filter: Row) => {
	const log: QueryLog = {};
	const query: { filter: Row; select?: string } = { filter };
	brandQueries.push(query);
	const ids = ((filter._id as Row | undefined)?.$in ?? []) as string[];
	return fakeQuery(() => {
		query.select = log.select;
		return storedBrands.filter((brand) => ids.includes(String(brand._id)));
	}, log);
});
const findBrandById = mock((id: unknown) =>
	fakeQuery(
		() => storedBrands.find((brand) => brand._id === id) ?? null,
		detailBrandLog
	)
);

mock.module("@updatenight/db", () => ({
	Brand: { find: findBrands, findById: findBrandById },
	Entry: {
		// The order of a search page as ids, or the counts of the libraries.
		aggregate: mock((pipeline: Row[]) =>
			pipeline.some((stage) => "$skip" in stage)
				? listItems.map(({ _id }) => ({ _id }))
				: libraryStats
		),
		countDocuments: mock(() => 4),
		find: findEntries,
		findOne: mock(() => fakeQuery(() => detailEntry, {})),
	},
}));

const { entries } = await import("./entries.ts");

const ACME = {
	_id: "brand-acme",
	logo: "https://cdn.example.test/acme.png",
	name: "Acme",
	slug: "acme",
	verified: true,
};
const BOLT = { _id: "brand-bolt", name: "Bolt", slug: "bolt", verified: false };
const BOLT_SHOWN = {
	_id: "brand-bolt",
	name: "Bolt",
	slug: "bolt",
	verified: false,
};

interface ListAnswer {
	items: Row[];
	sponsored: Row[];
}

async function list(query = ""): Promise<ListAnswer> {
	const response = await entries.request(`/${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as ListAnswer;
}

beforeEach(() => {
	listItems = [
		{ _id: "entry-1", kind: "tool", slug: "one", brandId: "brand-acme" },
		{ _id: "entry-2", kind: "tool", slug: "two", brandId: "brand-bolt" },
		{ _id: "entry-3", kind: "tool", slug: "three", brandId: "brand-acme" },
		{ _id: "entry-4", kind: "tool", slug: "four" },
	];
	sponsorItems = [];
	detailEntry = { _id: "entry-1", kind: "tool", slug: "one" };
	storedBrands = [ACME, BOLT];
	libraryStats = [];
	listLog = {};
	brandQueries = [];
	detailBrandLog = {};
	findBrands.mockClear();
	findBrandById.mockClear();
});

describe("the maker of each entry in the catalog list", () => {
	it("gives every entry with a maker its brand, with one publisher query", async () => {
		const { items } = await list("?kind=tool");

		expect(items).toEqual([
			{ ...listItems[0], brand: ACME },
			{ ...listItems[1], brand: BOLT_SHOWN },
			{ ...listItems[2], brand: ACME },
			{ _id: "entry-4", kind: "tool", slug: "four" },
		]);
		expect(brandQueries).toEqual([
			{
				filter: { _id: { $in: ["brand-acme", "brand-bolt"] } },
				select: "name slug logo verified",
			},
		]);
		// The list query itself reads the reference the lookup needs.
		expect(listLog.select?.split(" ")).toContain("brandId");
	});

	it("finds the makers of the page and of its sponsors in the same query", async () => {
		listItems = [{ _id: "entry-1", kind: "tool", brandId: "brand-acme" }];
		sponsorItems = [
			{ _id: "entry-9", kind: "tool", brandId: "brand-bolt" },
			{ _id: "entry-8", kind: "tool" },
		];

		const answer = await list("?kind=tool");

		expect(answer.items[0]?.brand).toEqual(ACME);
		expect(answer.sponsored).toEqual([
			{
				_id: "entry-9",
				brand: BOLT_SHOWN,
				brandId: "brand-bolt",
				kind: "tool",
				sponsorLabel: "Sponsored",
				sponsored: true,
			},
			{
				_id: "entry-8",
				kind: "tool",
				sponsorLabel: "Sponsored",
				sponsored: true,
			},
		]);
		expect(findBrands).toHaveBeenCalledTimes(1);
		expect(brandQueries[0]?.filter).toEqual({
			_id: { $in: ["brand-acme", "brand-bolt"] },
		});
	});

	it("runs no publisher query when no entry on the page has a maker", async () => {
		listItems = [
			{ _id: "entry-1", kind: "tool" },
			{ _id: "entry-2", kind: "tool", brandId: null },
		];

		for (const query of ["", "?kind=tool", "?fields=full", "?q=one&page=2"]) {
			const { items } = await list(query);

			expect(items).toEqual(listItems);
		}
		expect(findBrands).not.toHaveBeenCalled();
	});

	it("answers an entry without a brand when its publisher is gone", async () => {
		storedBrands = [ACME];

		const { items } = await list("?kind=tool");

		expect(items[0]?.brand).toEqual(ACME);
		expect(items[1]).toEqual(listItems[1]);
		expect(items[1]).not.toHaveProperty("brand");
	});

	it.each([
		["every field", "?fields=full"],
		["a later page", "?kind=tool&page=3&limit=2"],
		["an offset", "?offset=40"],
		["a search", "?q=one"],
		["filters", "?category=design&tags=ui&pricing=free&picture=real"],
		["no total", "?withTotal=false"],
	])("carries the maker with %s", async (_name, query) => {
		const { items } = await list(query);

		expect(items.map((item) => item.brand)).toEqual([
			ACME,
			BOLT_SHOWN,
			ACME,
			undefined,
		]);
		expect(findBrands).toHaveBeenCalledTimes(1);
	});

	it("keeps the maker next to the component counts of a library", async () => {
		listItems = [
			{ _id: "library-1", kind: "component-library", brandId: "brand-acme" },
			{ _id: "entry-2", kind: "tool", brandId: "brand-bolt" },
		];
		libraryStats = [{ _id: "library-1", count: 7, shots: [] }];

		for (const query of ["", "?kind=component-library"]) {
			const { items } = await list(query);

			expect(items[0]).toMatchObject({
				_id: "library-1",
				brand: ACME,
				componentCount: 7,
				previewShots: [],
			});
			expect(items[1]?.brand).toEqual(BOLT_SHOWN);
		}
		expect(findBrands).toHaveBeenCalledTimes(2);
	});

	it("sends only the public fields of the publisher", async () => {
		storedBrands = [
			{
				...ACME,
				createdFrom: "news",
				orgId: "org-private",
				outletKey: "acme.example.test",
				website: "https://acme.example.test",
			},
		];

		const { items } = await list("?kind=tool");

		expect(Object.keys(items[0]?.brand as Row).sort()).toEqual([
			"_id",
			"logo",
			"name",
			"slug",
			"verified",
		]);
	});
});

describe("the maker in the entry detail", () => {
	it("answers the same shape as the lists, read with the same fields", async () => {
		detailEntry = {
			_id: "entry-2",
			kind: "tool",
			slug: "two",
			brandId: "brand-bolt",
		};
		storedBrands = [{ ...BOLT, logo: null, orgId: "org-private" }];

		const response = await entries.request("/tool/two");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			...detailEntry,
			brand: BOLT_SHOWN,
		});
		expect(findBrandById).toHaveBeenCalledWith("brand-bolt");
		expect(detailBrandLog.select).toBe("name slug logo verified");

		// The list answers that brand the same way.
		listItems = [detailEntry];
		expect((await list("?kind=tool")).items[0]?.brand).toEqual(BOLT_SHOWN);
	});

	it("answers null for an entry without a maker, without a lookup", async () => {
		const response = await entries.request("/tool/one");

		expect(await response.json()).toEqual({ ...detailEntry, brand: null });
		expect(findBrandById).not.toHaveBeenCalled();
	});

	it("answers null when the publisher of the entry is gone", async () => {
		detailEntry = {
			_id: "entry-1",
			kind: "tool",
			slug: "one",
			brandId: "gone",
		};

		const response = await entries.request("/tool/one");

		expect(await response.json()).toEqual({ ...detailEntry, brand: null });
	});

	it("carries the maker in the detail of a component library", async () => {
		detailEntry = {
			_id: "library-1",
			kind: "component-library",
			slug: "acme-ui",
			brandId: "brand-acme",
		};
		listItems = [];

		const response = await entries.request("/component-library/acme-ui");

		expect(await response.json()).toMatchObject({
			brand: ACME,
			componentCount: 0,
			components: [],
		});
	});
});
