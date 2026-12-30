import { beforeEach, describe, expect, it, mock } from "bun:test";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import { ENTRY_LIST_FIELDS } from "../lib/entry-list-query.ts";

const componentPreview = { type: "demo", demoId: "button" } as const;
const savedComponent = {
	_id: { toString: () => "component-1" },
	componentLibrarySlug: "shadcn-ui",
	componentPreview,
	componentSlug: "button",
	kind: "component",
	name: "Button",
	slug: "library-1-button",
	tagline: "Accessible action control",
};
const componentSave = {
	_id: "save-1",
	collectionIds: [],
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
	entryId: savedComponent,
};
let saves: Record<string, unknown>[] = [componentSave];
const lean = mock(async () => saves);
const populate = mock(() => ({ lean }));
const sort = mock(() => ({ populate }));
const find = mock(() => ({ sort }));

// The publishers the maker lookup of the saved entries can find.
const ACME = {
	_id: "brand-acme",
	logo: "https://cdn.example.test/acme.png",
	name: "Acme",
	slug: "acme",
	verified: true,
};
const BOLT = { _id: "brand-bolt", name: "Bolt", slug: "bolt", verified: false };
let brandSelect: string | undefined;
const findBrands = mock((filter: { _id: { $in: string[] } }) => ({
	select(fields: string) {
		brandSelect = fields;
		return {
			lean: async () =>
				[ACME, BOLT].filter((brand) => filter._id.$in.includes(brand._id)),
		};
	},
}));

mock.module("@updatenight/db", () => ({
	Brand: { find: findBrands },
	Collection: {},
	Save: { find },
	Subscription: {},
}));

const { library } = await import("./library.ts");

function authenticatedLibraryApi() {
	return appWithViewer("/api/library", library, () => ({
		id: "user-1",
		email: "builder@example.com",
	}));
}

beforeEach(() => {
	saves = [componentSave];
	brandSelect = undefined;
	findBrands.mockClear();
	lean.mockClear();
	populate.mockClear();
	sort.mockClear();
	find.mockClear();
});

describe("saved component previews", () => {
	it("returns nested component preview metadata for the Library cards", async () => {
		const response = await authenticatedLibraryApi().request("/api/library");
		const data = (await response.json()) as Array<{
			entryId: Record<string, unknown>;
		}>;

		expect(response.status).toBe(200);
		expect(find).toHaveBeenCalledWith({
			userId: "user-1",
			organizationId: null,
		});
		expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
		// Only published entries are filled in; the save itself always stays.
		expect(populate).toHaveBeenCalledWith({
			path: "entryId",
			match: { status: "published" },
			select: ENTRY_LIST_FIELDS,
		});
		expect(data[0]?.entryId).toMatchObject({
			kind: "component",
			componentLibrarySlug: "shadcn-ui",
			componentSlug: "button",
			componentPreview,
		});
	});
});

describe("the maker of each saved entry", () => {
	function savedTool(id: string, brandId?: string) {
		return {
			_id: `save-${id}`,
			entryId: { _id: id, kind: "tool", ...(brandId ? { brandId } : {}) },
		};
	}

	async function savedEntries() {
		const response = await authenticatedLibraryApi().request("/api/library");
		expect(response.status).toBe(200);
		return (
			(await response.json()) as { entryId: Record<string, unknown> | null }[]
		).map((save) => save.entryId);
	}

	it("gives every saved entry its brand with one publisher query", async () => {
		saves = [
			savedTool("entry-1", "brand-acme"),
			savedTool("entry-2", "brand-bolt"),
			savedTool("entry-3", "brand-acme"),
			savedTool("entry-4"),
		];

		expect(await savedEntries()).toEqual([
			{ _id: "entry-1", kind: "tool", brandId: "brand-acme", brand: ACME },
			{ _id: "entry-2", kind: "tool", brandId: "brand-bolt", brand: BOLT },
			{ _id: "entry-3", kind: "tool", brandId: "brand-acme", brand: ACME },
			{ _id: "entry-4", kind: "tool" },
		]);
		expect(findBrands.mock.calls).toEqual([
			[{ _id: { $in: ["brand-acme", "brand-bolt"] } }],
		]);
		expect(brandSelect).toBe("name slug logo verified");
	});

	it("runs no publisher query when no saved entry has a maker", async () => {
		const entries = await savedEntries();

		expect(entries[0]).not.toHaveProperty("brand");
		expect(findBrands).not.toHaveBeenCalled();
	});

	it("keeps a save whose entry is gone, or whose publisher is gone", async () => {
		saves = [
			{ _id: "save-gone", entryId: null },
			savedTool("entry-1", "brand-deleted"),
			savedTool("entry-2", "brand-acme"),
		];

		expect(await savedEntries()).toEqual([
			null,
			{ _id: "entry-1", kind: "tool", brandId: "brand-deleted" },
			{ _id: "entry-2", kind: "tool", brandId: "brand-acme", brand: ACME },
		]);
	});
});
