import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import {
	ENTRY_DETAIL_EXCLUDED_FIELDS,
	entryListSort,
} from "../lib/entry-list-query.ts";

let listItems: Record<string, unknown>[] = [];
let detailEntry: Record<string, unknown> | null = null;
let componentCounts: Array<{ _id: unknown; count: number }> = [];
let totalCount = 21;
let listFilter: Record<string, unknown> | undefined;
let detailBrand: Record<string, unknown> | null = null;

let listLog: QueryLog = {};
let detailLog: QueryLog = {};
let brandLog: QueryLog = {};
// The category sponsors of a kind are read with a query of their own.
let sponsorItems: Record<string, unknown>[] = [];
let sponsorFilter: Record<string, unknown> | undefined;
let sponsorLog: QueryLog = {};
const findEntries = mock((filter: Record<string, unknown>) => {
	if ("categorySponsorUntil" in filter) {
		sponsorFilter = filter;
		return fakeQuery(() => sponsorItems, sponsorLog);
	}
	listFilter = filter;
	return fakeQuery(() => listItems, listLog);
});
const countEntries = mock((filter: Record<string, unknown>) => {
	listFilter = filter;
	return totalCount;
});
const findOneEntry = mock(() => fakeQuery(() => detailEntry, detailLog));
const findBrandById = mock(() => fakeQuery(() => detailBrand, brandLog));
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
	listLog = {};
	sponsorItems = [];
	sponsorFilter = undefined;
	sponsorLog = {};
	detailLog = {};
	brandLog = {};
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
		// A search that names no order opens with its best match.
		expect(listLog.sort).toEqual({ score: { $meta: "textScore" }, _id: 1 });
		expect(listLog.skip).toBe(20);
		expect(listLog.limit).toBe(10);
		expect(await response.json()).toMatchObject({
			items: listItems,
			total: 21,
			page: 3,
			limit: 10,
			offset: 20,
			pages: 3,
		});
	});

	it("orders a list by the order asked for (see entryListSort)", async () => {
		await entries.request("/?kind=component&sort=updated");
		expect(listLog.sort).toEqual(entryListSort("updated", "component"));
		await entries.request("/?kind=tool&sort=stars");
		expect(listLog.sort).toEqual(entryListSort("stars", "tool"));
		// The mix is for single components only: any other list is newest first.
		await entries.request("/?kind=tool&sort=mix");
		expect(listLog.sort).toEqual({ publishedAt: -1 });
		await entries.request("/?kind=tool&q=claude+code&sort=newest");
		expect(listLog.sort).toEqual({ publishedAt: -1, _id: 1 });
		expect((await entries.request("/?sort=random")).status).toBe(400);
	});

	it("returns the category sponsors of the kind as a list of their own on the first page", async () => {
		const organic = [
			{ _id: "entry-1", kind: "tool", slug: "newest", sponsored: false },
			{ _id: "entry-2", kind: "tool", slug: "paying", sponsored: true },
			{ _id: "entry-3", kind: "tool", slug: "oldest", sponsored: false },
		];
		listItems = organic;
		sponsorItems = [
			{ _id: "entry-2", kind: "tool", slug: "paying", sponsored: true },
			{ _id: "entry-9", kind: "tool", slug: "from-page-four" },
		];

		const response = await entries.request("/?kind=tool&limit=3");
		const body = (await response.json()) as {
			items: Record<string, unknown>[];
			sponsored: Record<string, unknown>[];
			total: number;
		};

		expect(response.status).toBe(200);
		// The organic list is what it is without sponsors: same query, same
		// order, same total, and the paying entry keeps its own place in it.
		expect(body.items).toEqual(organic);
		expect(body.total).toBe(21);
		expect(listFilter).toEqual({ status: "published", kind: "tool" });
		expect(listLog.sort).toEqual({ publishedAt: -1 });
		expect(listLog.skip).toBe(0);
		expect(listLog.limit).toBe(3);
		// Sponsors come apart from it, each one marked.
		expect(body.sponsored).toEqual([
			{
				_id: "entry-2",
				kind: "tool",
				slug: "paying",
				sponsored: true,
				sponsorLabel: "Sponsored",
			},
			{
				_id: "entry-9",
				kind: "tool",
				slug: "from-page-four",
				sponsored: true,
				sponsorLabel: "Sponsored",
			},
		]);
		expect(sponsorFilter).toEqual({
			kind: "tool",
			status: "published",
			categorySponsorUntil: { $gt: expect.any(Date) },
		});
		expect(sponsorLog.sort).toEqual({ categorySponsorUntil: 1, _id: 1 });
		expect(sponsorLog.limit).toBe(5);
		expect(sponsorLog.select).toBe(ENTRY_DETAIL_EXCLUDED_FIELDS);
	});

	it("returns no sponsors after the first page or without a kind", async () => {
		sponsorItems = [{ _id: "entry-2", kind: "tool", slug: "paying" }];

		for (const query of [
			"/?kind=tool&page=2",
			"/?kind=tool&offset=24",
			"/?kind=tool&limit=10&offset=1",
			"/",
			"/?q=vector",
		]) {
			const response = await entries.request(query);
			const body = (await response.json()) as { sponsored: unknown[] };

			expect(response.status).toBe(200);
			expect(body.sponsored).toEqual([]);
		}
		expect(sponsorFilter).toBeUndefined();
	});

	it("takes no sponsor flag from the query string", async () => {
		const response = await entries.request(
			"/?kind=tool&sponsored=true&categorySponsorUntil=2099-01-01&sponsorLabel=x"
		);
		const body = (await response.json()) as { sponsored: unknown[] };

		expect(response.status).toBe(200);
		expect(body.sponsored).toEqual([]);
		expect(listFilter).toEqual({ status: "published", kind: "tool" });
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
		const pipeline = (aggregateEntries.mock.calls[0] as unknown[])[0] as Record<
			string,
			unknown
		>[];
		expect(pipeline[0]).toEqual({
			$match: {
				kind: "component",
				status: "published",
				parentLibraryId: { $in: [listItems[0]?._id] },
			},
		});
		expect(await response.json()).toMatchObject({
			items: [{ slug: "shadcn-ui", componentCount: 7, previewShots: [] }],
		});
	});

	it("gives each library up to three photos of its components", async () => {
		listItems = [
			{
				_id: { toString: () => "library-1" },
				kind: "component-library",
				slug: "shadcn-ui",
			},
		];
		const shot = {
			background: "#ffffff",
			name: "Button",
			url: "https://assets.updatenight.com/component-captures/button.webp",
		};
		componentCounts = [{ _id: "library-1", count: 7, shots: [shot] } as never];
		const response = await entries.request("/?kind=component-library");

		expect(await response.json()).toMatchObject({
			items: [{ slug: "shadcn-ui", componentCount: 7, previewShots: [shot] }],
		});
		const pipeline = (aggregateEntries.mock.calls[0] as unknown[])[0] as Record<
			string,
			{ shots?: { $slice?: [unknown, number] } }
		>[];
		expect(pipeline.at(-1)?.$project?.shots?.$slice?.[1]).toBe(3);
	});

	it("gives the libraries in a mixed list their photos too", async () => {
		listItems = [
			{ _id: { toString: () => "tool-1" }, kind: "tool", slug: "atlas" },
			{
				_id: { toString: () => "library-1" },
				kind: "component-library",
				slug: "shadcn-ui",
			},
		];
		const shot = {
			background: "#101010",
			name: "Card",
			url: "https://assets.updatenight.com/component-captures/card.webp",
		};
		componentCounts = [{ _id: "library-1", count: 4, shots: [shot] } as never];
		const response = await entries.request("/");

		const pipeline = (aggregateEntries.mock.calls[0] as unknown[])[0] as Record<
			string,
			unknown
		>[];
		expect(pipeline[0]).toEqual({
			$match: {
				kind: "component",
				status: "published",
				parentLibraryId: { $in: [listItems[1]?._id] },
			},
		});
		const body = (await response.json()) as { items: unknown[] };
		expect(body.items[0]).not.toHaveProperty("previewShots");
		expect(body.items[1]).toMatchObject({
			slug: "shadcn-ui",
			componentCount: 4,
			previewShots: [shot],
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
	// Every field a list answers, in the order of the alphabet.
	const listFields =
		"brandId categories componentChangedAt componentLibrarySlug componentPreview componentSlug description docsUrl featured github.changedAt github.pushedAt github.stars homepageUrl installSnippet kind logo name ogImage parentLibraryId pricing publishedAt repoUrl sharedAt slug source.kind sponsored status tagline tags".split(
			" "
		);

	it("selects exactly the list fields by default", async () => {
		const response = await entries.request("/?kind=tool&limit=50");

		expect(response.status).toBe(200);
		expect(listLog.select?.split(" ").sort()).toEqual(listFields);
		for (const heavy of ["body", "screenshots", "source", "addedBy"]) {
			expect(listLog.select?.split(" ")).not.toContain(heavy);
		}
	});

	it("keeps full documents behind the explicit fields=full opt-in", async () => {
		const response = await entries.request("/?kind=component&fields=full");

		expect(response.status).toBe(200);
		expect(listLog.select).toBe(ENTRY_DETAIL_EXCLUDED_FIELDS);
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
			verified: true,
		};
		const response = await entries.request("/tool/vector-atlas");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			...detailEntry,
			brand: detailBrand,
		});
		expect(findBrandById).toHaveBeenCalledWith("brand-1");
		// entries.brands.test.ts covers the maker: its shape, and no lookup
		// for an entry without one.
		expect(brandLog.select).toBe("name slug logo verified");
		expect(detailLog.select?.split(" ").sort()).toEqual([
			"-addedBy",
			"-aiModel",
			"-aiProcessed",
			"-aiProcessedAt",
			"-componentSyncNote",
			"-dedupeKeys",
			"-github.error",
			"-safetyFlags",
			"-source.ref",
		]);
		expect(findOneEntry).toHaveBeenCalledWith({
			kind: "tool",
			slug: "vector-atlas",
			status: "published",
		});
	});

	it("lists the published components of a library in its detail response", async () => {
		detailEntry = {
			_id: "library-1",
			kind: "component-library",
			slug: "example-ui",
		};
		listItems = [
			{
				name: "Button",
				componentSlug: "button",
				tagline: "A button.",
				componentPreview: { type: "image", url: "https://x.dev/b.png" },
				installSnippet: "npx shadcn@latest add https://x.dev/r/button.json",
				tags: ["Example UI", "component"],
			},
			{ name: "Hero", componentSlug: "hero", tags: ["Example UI", "block"] },
		];
		const response = await entries.request("/component-library/example-ui");

		expect(response.status).toBe(200);
		expect(listFilter).toEqual({
			kind: "component",
			parentLibraryId: "library-1",
			status: "published",
		});
		expect(listLog.sort).toEqual({ name: 1 });
		expect(listLog.limit).toBe(400);
		expect(await response.json()).toEqual({
			...detailEntry,
			brand: null,
			componentCount: 2,
			components: [
				{
					name: "Button",
					slug: "button",
					tagline: "A button.",
					preview: { type: "image", url: "https://x.dev/b.png" },
					image: null,
					installSnippet: "npx shadcn@latest add https://x.dev/r/button.json",
					docsUrl: null,
					block: false,
				},
				{
					name: "Hero",
					slug: "hero",
					tagline: "",
					preview: null,
					image: null,
					installSnippet: null,
					docsUrl: null,
					block: true,
				},
			],
		});
	});
});

describe("components in lists", () => {
	it("leaves single components out of a list without a kind unless asked", async () => {
		await entries.request("/");
		expect(listFilter).toEqual({
			status: "published",
			kind: { $ne: "component" },
		});

		await entries.request("/?includeComponents=true");
		expect(listFilter).toEqual({ status: "published" });

		await entries.request("/?kind=component");
		expect(listFilter).toEqual({ status: "published", kind: "component" });
	});

	it("accepts library as a short form of componentLibrarySlug", async () => {
		await entries.request("/?kind=component&library=magic-ui");
		expect(listFilter).toEqual({
			status: "published",
			kind: "component",
			componentLibrarySlug: "magic-ui",
		});

		await entries.request("/?library=magic-ui");
		expect(listFilter).toEqual({
			status: "published",
			componentLibrarySlug: "magic-ui",
		});
	});
});
