import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";

// The maker of an entry in the list answers: its shape, and how many
// publisher queries a page costs. The database is a stand-in.

type Row = Record<string, unknown>;

let stored: Row[] = [];
let queries: { filter: Row; log: QueryLog }[] = [];
const findBrands = mock((filter: Row) => {
	const log: QueryLog = {};
	queries.push({ filter, log });
	const ids = ((filter._id as Row | undefined)?.$in ?? []) as string[];
	return fakeQuery(
		() => stored.filter((brand) => ids.includes(String(brand._id))),
		log
	);
});

mock.module("@updatenight/db", () => ({ Brand: { find: findBrands } }));

const {
	ENTRY_BRAND_FIELDS,
	entryBrandsOf,
	toEntryBrand,
	withEntryBrands,
	withEntryBrandsFrom,
	withHeldEntryBrands,
} = await import("./entry-brands.ts");

const ACME = {
	_id: "brand-acme",
	logo: "https://cdn.example.test/acme.png",
	name: "Acme",
	slug: "acme",
	verified: true,
};
const BOLT = { _id: "brand-bolt", name: "Bolt", slug: "bolt" };

const ACME_SHOWN = {
	_id: "brand-acme",
	logo: "https://cdn.example.test/acme.png",
	name: "Acme",
	slug: "acme",
	verified: true,
};
const BOLT_SHOWN = {
	_id: "brand-bolt",
	name: "Bolt",
	slug: "bolt",
	verified: false,
};

beforeEach(() => {
	stored = [ACME, BOLT];
	queries = [];
	findBrands.mockClear();
});

describe("the shape of a maker", () => {
	it("sends the id as text, the name, the slug, the logo and verified", () => {
		expect(
			toEntryBrand({ ...ACME, _id: { toString: () => "brand-acme" } })
		).toEqual(ACME_SHOWN);
	});

	it("leaves the logo out when there is none and always says verified", () => {
		expect(toEntryBrand(BOLT)).toEqual(BOLT_SHOWN);
		expect(toEntryBrand({ ...BOLT, logo: null, verified: null })).toEqual(
			BOLT_SHOWN
		);
		expect(toEntryBrand({ ...BOLT, logo: "" })).toEqual(BOLT_SHOWN);
	});

	it("sends nothing else a publisher holds", () => {
		const shown = toEntryBrand({
			...ACME,
			createdFrom: "news",
			description: "Makes tools",
			orgId: "org-private",
			outletKey: "acme.example.test",
			website: "https://acme.example.test",
		} as typeof ACME);

		expect(Object.keys(shown).sort()).toEqual([
			"_id",
			"logo",
			"name",
			"slug",
			"verified",
		]);
	});
});

describe("the makers of a page of entries", () => {
	it("asks for every maker of the page once, in one query", async () => {
		const page = [
			{ _id: "entry-1", brandId: "brand-acme" },
			{ _id: "entry-2", brandId: "brand-bolt" },
			{ _id: "entry-3", brandId: "brand-acme" },
			{ _id: "entry-4" },
		];

		expect(await withEntryBrands(page)).toEqual([
			{ _id: "entry-1", brandId: "brand-acme", brand: ACME_SHOWN },
			{ _id: "entry-2", brandId: "brand-bolt", brand: BOLT_SHOWN },
			{ _id: "entry-3", brandId: "brand-acme", brand: ACME_SHOWN },
			{ _id: "entry-4" },
		]);
		expect(queries).toEqual([
			{
				filter: { _id: { $in: ["brand-acme", "brand-bolt"] } },
				log: { select: "name slug logo verified" },
			},
		]);
		expect(ENTRY_BRAND_FIELDS).toBe("name slug logo verified");
	});

	it("runs no query when no entry has a maker", async () => {
		const page = [{ _id: "entry-1" }, { _id: "entry-2", brandId: null }];

		expect(await withEntryBrands(page)).toEqual(page);
		expect(await withEntryBrands([])).toEqual([]);
		expect(await entryBrandsOf(page)).toEqual([]);
		expect(findBrands).not.toHaveBeenCalled();
	});

	it("answers an entry without a maker when its publisher is gone", async () => {
		stored = [ACME];
		const page = [
			{ _id: "entry-1", brandId: "brand-gone" },
			{ _id: "entry-2", brandId: "brand-acme" },
		];

		expect(await withEntryBrands(page)).toEqual([
			{ _id: "entry-1", brandId: "brand-gone" },
			{ _id: "entry-2", brandId: "brand-acme", brand: ACME_SHOWN },
		]);
	});

	it("matches the maker by the text of its id and keeps brandId", () => {
		const objectId = { toString: () => "brand-acme" };
		const [entry] = withEntryBrandsFrom(
			[{ _id: "entry-1", brandId: objectId, name: "Tool" }],
			[ACME]
		);

		expect(entry).toEqual({
			_id: "entry-1",
			brand: ACME_SHOWN,
			brandId: objectId,
			name: "Tool",
		});
	});

	it("answers from the brands in hand without a query", () => {
		expect(
			withEntryBrandsFrom([{ _id: "entry-1", brandId: "brand-bolt" }], [BOLT])
		).toEqual([{ _id: "entry-1", brandId: "brand-bolt", brand: BOLT_SHOWN }]);
		expect(findBrands).not.toHaveBeenCalled();
	});
});

describe("the makers of entries held by other rows", () => {
	it("gives each held entry its maker with one query for the list", async () => {
		const saves: Row[] = [
			{ _id: "save-1", entryId: { _id: "entry-1", brandId: "brand-acme" } },
			{ _id: "save-2", entryId: { _id: "entry-2", brandId: "brand-bolt" } },
			{ _id: "save-3", entryId: { _id: "entry-3", brandId: "brand-acme" } },
			{ _id: "save-4", entryId: { _id: "entry-4" } },
		];

		expect(await withHeldEntryBrands(saves)).toEqual([
			{
				_id: "save-1",
				entryId: { _id: "entry-1", brandId: "brand-acme", brand: ACME_SHOWN },
			},
			{
				_id: "save-2",
				entryId: { _id: "entry-2", brandId: "brand-bolt", brand: BOLT_SHOWN },
			},
			{
				_id: "save-3",
				entryId: { _id: "entry-3", brandId: "brand-acme", brand: ACME_SHOWN },
			},
			{ _id: "save-4", entryId: { _id: "entry-4" } },
		]);
		expect(findBrands).toHaveBeenCalledTimes(1);
		expect(queries[0]?.filter).toEqual({
			_id: { $in: ["brand-acme", "brand-bolt"] },
		});
	});

	it("leaves a row as it is when its entry is gone or was not loaded", async () => {
		const saves: Row[] = [
			{ _id: "save-1", entryId: null },
			{ _id: "save-2", entryId: "entry-2" },
			{ _id: "save-3" },
		];

		expect(await withHeldEntryBrands(saves)).toEqual(saves);
		expect(findBrands).not.toHaveBeenCalled();
	});
});
