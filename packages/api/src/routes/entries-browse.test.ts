import { beforeEach, describe, expect, it, mock } from "bun:test";

let listItems: Record<string, unknown>[] = [];
let detailEntry: Record<string, unknown> | null = null;
let componentCounts: Array<{ _id: unknown; count: number }> = [];
let totalCount = 21;
let listFilter: Record<string, unknown> | undefined;
let sortValue: Record<string, number> | undefined;
let skipValue: number | undefined;
let limitValue: number | undefined;

const listQuery = {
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
const findOneEntry = mock(() => ({ lean: async () => detailEntry }));
const aggregateEntries = mock(() => componentCounts);

mock.module("@updatenight/db", () => ({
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
		expect(await response.json()).toEqual(detailEntry);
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
