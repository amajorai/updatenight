import { beforeEach, describe, expect, it, mock } from "bun:test";

let listItems: Record<string, unknown>[] = [];
let detailEntry: Record<string, unknown> | null = null;
let componentCounts: Array<{ _id: unknown; count: number }> = [];
let totalCount = 21;
let listFilter: Record<string, unknown> | undefined;
let sortValue: Record<string, number> | undefined;
let skipValue: number | undefined;
let limitValue: number | undefined;
let selectValue: string | undefined;
let detailSelect: string | undefined;
let brandSelect: string | undefined;
let detailBrand: Record<string, unknown> | null = null;

const listQuery = {
	select(value: string) {
		selectValue = value;
		return listQuery;
	},
	sort(value: Record<string, number>) {
		sortValue = value;
		return listQuery;
	},
	skip(value: number) {
		skipValue = value;
		return listQuery;
	},
	limit(value: number) {
		limitValue = value;
		return listQuery;
	},
	lean() {
		return listItems;
	},
};
const findEntries = mock((filter: Record<string, unknown>) => {
	listFilter = filter;
	return listQuery;
});
const countEntries = mock((filter: Record<string, unknown>) => {
	listFilter = filter;
	return totalCount;
});
const findOneEntry = mock(() => ({
	select(value: string) {
		detailSelect = value;
		return { lean: async () => detailEntry };
	},
}));
const findBrandById = mock(() => ({
	select(value: string) {
		brandSelect = value;
		return { lean: async () => detailBrand };
	},
}));
const aggregateEntries = mock(() => componentCounts);

mock.module("@updatenight/db", () => ({
	Brand: { findById: findBrandById },
	Entry: {
		aggregate: aggregateEntries,
		countDocuments: countEntries,
		find: findEntries,
		findOne: findOneEntry,
	},
}));

const { entries } = await import("./entries.ts");

beforeEach(() => {
	listItems = [
		{ _id: "entry-1", kind: "component", slug: "button" },
		{ _id: "entry-2", kind: "component", slug: "input" },
	];
	detailEntry = { _id: "entry-1", kind: "tool", slug: "vector-atlas" };
	componentCounts = [];
	totalCount = 21;
	listFilter = undefined;
	sortValue = undefined;
	skipValue = undefined;
	limitValue = undefined;
	selectValue = undefined;
	detailSelect = undefined;
	brandSelect = undefined;
	detailBrand = null;
	findBrandById.mockClear();
	findEntries.mockClear();
	countEntries.mockClear();
	findOneEntry.mockClear();
	aggregateEntries.mockClear();
});

describe("published catalog browsing", () => {
	it("applies filters and page offsets to the database query", async () => {
		const response = await entries.request(
			"/?kind=component&category=components,design&componentLibrarySlug=shadcn-ui&pricing=free&q=button&tags=forms,inputs&page=3&limit=10"
		);

		expect(response.status).toBe(200);
		expect(listFilter).toEqual({
			status: "published",
			kind: "component",
			categories: { $in: ["components", "design"] },
			componentLibrarySlug: "shadcn-ui",
			pricing: "free",
			$text: { $search: "button" },
			tags: { $in: ["forms", "inputs"] },
		});
		expect(sortValue).toEqual({ publishedAt: -1 });
		expect(skipValue).toBe(20);
		expect(limitValue).toBe(10);
		expect(await response.json()).toMatchObject({
			items: listItems,
			total: 21,
			page: 3,
			limit: 10,
			offset: 20,
			pages: 3,
		});
	});

	it("adds published component counts to component-library cards", async () => {
		listItems = [
			{
				_id: { toString: () => "library-1" },
				kind: "component-library",
				slug: "shadcn-ui",
			},
		];
		componentCounts = [{ _id: "library-1", count: 7 }];
		const response = await entries.request("/?kind=component-library");

		expect(response.status).toBe(200);
		expect(aggregateEntries).toHaveBeenCalledWith([
			{
				$match: {
					kind: "component",
					status: "published",
					parentLibraryId: { $in: [listItems[0]?._id] },
				},
			},
			{ $group: { _id: "$parentLibraryId", count: { $sum: 1 } } },
		]);
		expect(await response.json()).toMatchObject({
			items: [{ slug: "shadcn-ui", componentCount: 7 }],
		});
	});

	it("returns only published entries from a kind and slug route", async () => {
		const response = await entries.request("/tool/vector-atlas");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ...detailEntry, brand: null });
		expect(findOneEntry).toHaveBeenCalledWith({
			kind: "tool",
			slug: "vector-atlas",
			status: "published",
		});

		detailEntry = null;
		const missing = await entries.request("/tool/unpublished");
		expect(missing.status).toBe(404);
	});

	it("rejects page limits outside the supported range before querying", async () => {
		const response = await entries.request("/?limit=0");

		expect(response.status).toBe(400);
		expect(findEntries).not.toHaveBeenCalled();
	});
});

describe("catalog list payload", () => {
	const listFields = [
		"brandId",
		"categories",
		"componentLibrarySlug",
		"componentPreview",
		"componentSlug",
		"description",
		"docsUrl",
		"featured",
		"homepageUrl",
		"installSnippet",
		"kind",
		"name",
		"ogImage",
		"parentLibraryId",
		"pricing",
		"publishedAt",
		"repoUrl",
		"slug",
		"sponsored",
		"status",
		"tagline",
		"tags",
	];

	it("selects exactly the list fields by default", async () => {
		const response = await entries.request("/?kind=tool&limit=50");

		expect(response.status).toBe(200);
		expect(selectValue?.split(" ").sort()).toEqual(listFields);
		for (const heavy of ["body", "screenshots", "source", "addedBy"]) {
			expect(selectValue?.split(" ")).not.toContain(heavy);
		}
	});

	it("keeps full documents behind the explicit fields=full opt-in", async () => {
		const response = await entries.request("/?kind=component&fields=full");

		expect(response.status).toBe(200);
		expect(selectValue).toBeUndefined();
		expect(listFilter).toMatchObject({ status: "published" });
	});

	it("rejects unknown fields and withTotal values", async () => {
		for (const query of ["fields=all", "withTotal=no"]) {
			const response = await entries.request(`/?${query}`);
			expect(response.status).toBe(400);
		}
		expect(findEntries).not.toHaveBeenCalled();
	});

	it("skips the count when withTotal=false", async () => {
		const response = await entries.request("/?kind=tool&withTotal=false");
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(countEntries).not.toHaveBeenCalled();
		expect(body).not.toHaveProperty("total");
		expect(body).not.toHaveProperty("pages");
		expect(body).toMatchObject({ items: listItems, page: 1, limit: 24 });
	});

	it("always filters list queries to published entries", async () => {
		for (const query of ["", "fields=full", "withTotal=false", "kind=tool"]) {
			listFilter = undefined;
			await entries.request(`/?${query}`);
			expect(listFilter).toMatchObject({ status: "published" });
		}
	});
});

describe("catalog detail payload", () => {
	it("embeds the brand and leaves out internal fields", async () => {
		detailEntry = {
			_id: "entry-1",
			brandId: "brand-1",
			kind: "tool",
			slug: "vector-atlas",
		};
		detailBrand = {
			_id: "brand-1",
			logo: "l.png",
			name: "Atlas",
			slug: "atlas",
		};
		const response = await entries.request("/tool/vector-atlas");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			...detailEntry,
			brand: detailBrand,
		});
		expect(findBrandById).toHaveBeenCalledWith("brand-1");
		expect(brandSelect).toBe("name slug logo");
		expect(detailSelect?.split(" ").sort()).toEqual([
			"-addedBy",
			"-aiModel",
			"-aiProcessed",
			"-aiProcessedAt",
			"-source",
		]);
		expect(findOneEntry).toHaveBeenCalledWith({
			kind: "tool",
			slug: "vector-atlas",
			status: "published",
		});
	});

	it("does not look up a brand for entries without one", async () => {
		await entries.request("/tool/vector-atlas");

		expect(findBrandById).not.toHaveBeenCalled();
	});
});
