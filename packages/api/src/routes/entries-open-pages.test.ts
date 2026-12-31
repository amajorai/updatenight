import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import { type Doc, matchesFilter } from "@updatenight/db/testing/memory-mongo";

// The stored entries; every read answers with the rows its filter selects.
let rows: Doc[] = [];
const found = (filter: Doc) => rows.filter((row) => matchesFilter(row, filter));

mock.module("@updatenight/db", () => ({
	Brand: { find: () => fakeQuery(() => []) },
	Entry: {
		aggregate: ([first]: { $match: Doc }[]) =>
			found(first?.$match ?? {}).map((row) => ({ _id: row._id })),
		countDocuments: (filter: Doc) => found(filter).length,
		distinct: (field: string, filter: Doc) =>
			found(filter).map((row) => row[field]),
		find: (filter: Doc) => fakeQuery(() => found(filter)),
		findOne: (filter: Doc) => fakeQuery(() => found(filter)[0] ?? null),
	},
}));

const { entries } = await import("./entries.ts");

const component = (slug: string, library?: string): Doc => ({
	_id: slug,
	kind: "component",
	slug,
	status: "published",
	componentSlug: slug,
	...(library ? { componentLibrarySlug: library } : {}),
});

const library = (slug: string, status: string): Doc => ({
	_id: slug,
	kind: "component-library",
	name: slug,
	slug,
	status,
});

const tool = (slug: string, mergedInto?: string): Doc => ({
	_id: `id-${slug}`,
	kind: "tool",
	slug,
	status: mergedInto ? "archived" : "published",
	...(mergedInto ? { duplicateOf: `id-${mergedInto}` } : {}),
});

describe("the list of every component", () => {
	beforeEach(() => {
		rows = [
			library("open-ui", "published"),
			library("draft-ui", "draft"),
			library("old-ui", "archived"),
			component("button", "open-ui"),
			component("card", "draft-ui"),
			component("menu", "old-ui"),
			component("island"),
		];
	});

	for (const sort of ["newest", "updated", "mix"]) {
		it(`lists and counts only components with a page (${sort})`, async () => {
			const response = await entries.request(`/?kind=component&sort=${sort}`);
			const answer = (await response.json()) as { items: Doc[]; total: number };
			expect(answer.items.map((item) => item.slug)).toEqual(["button"]);
			expect(answer.total).toBe(1);
		});
	}
});

describe("the old address of a merged entry", () => {
	const slugAt = async (slug: string) => {
		const response = await entries.request(`/tool/${slug}`);
		return response.status === 200
			? ((await response.json()) as Doc).slug
			: response.status;
	};

	it("answers with the entry it was merged into", async () => {
		rows = [tool("a", "b"), tool("b")];
		expect(await slugAt("a")).toBe("b");
	});

	it("goes on when that entry was merged later", async () => {
		rows = [tool("a", "b"), tool("b", "c"), tool("c")];
		expect(await slugAt("a")).toBe("c");
		expect(await slugAt("b")).toBe("c");
	});

	it("is not found when nothing is left, or when merges go in a circle", async () => {
		rows = [tool("a", "gone"), tool("x", "y"), tool("y", "x")];
		expect(await slugAt("a")).toBe(404);
		expect(await slugAt("x")).toBe(404);
	});
});
