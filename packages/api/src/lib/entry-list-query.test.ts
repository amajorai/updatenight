import { expect, test } from "bun:test";
import { CATALOG_CATEGORIES } from "@updatenight/types/taxonomy";
import {
	buildEntryListFilter,
	buildEntryListPage,
	defaultEntryListSort,
	ENTRY_LIST_FIELDS,
	entryListSort,
	GITHUB_PREVIEW_IMAGE,
} from "./entry-list-query.ts";

test("a list item carries the entry's own logo for its card", () => {
	expect(ENTRY_LIST_FIELDS.split(" ")).toContain("logo");
});

test("a list is newest first unless another order is asked for", () => {
	expect(entryListSort("newest")).toEqual({ publishedAt: -1 });
	expect(entryListSort("newest", "component")).toEqual({ publishedAt: -1 });
});

test("a search opens with its best match, and keeps an order that is asked for", () => {
	expect(defaultEntryListSort(" claude code ")).toBe("best");
	expect(defaultEntryListSort("  ")).toBe("newest");
	expect(defaultEntryListSort(undefined)).toBe("newest");
	expect(entryListSort("best", "tool", { q: "claude code" })).toEqual({
		score: { $meta: "textScore" },
		_id: 1,
	});
	// Without a search there is no score to sort by.
	expect(entryListSort("best", "tool")).toEqual({ publishedAt: -1 });
	expect(entryListSort("best", "tool", { q: " " })).toEqual({
		publishedAt: -1,
	});
	expect(entryListSort("stars", "tool", { q: "claude code" })).toEqual(
		entryListSort("stars", "tool")
	);
});

test("the id settles equal dates where the newest list is sorted in memory", () => {
	const settled = { publishedAt: -1, _id: 1 };
	// Every component of one library sync has the same date.
	expect(
		entryListSort("newest", "component", { componentLibrarySlug: "shadcn-ui" })
	).toEqual(settled);
	expect(entryListSort("newest", "component", { q: "button" })).toEqual(
		settled
	);
});

test("the last change of a single component is its own, of any other kind its repository's last push", () => {
	expect(entryListSort("updated", "component")).toEqual({
		componentChangedAt: -1,
		publishedAt: -1,
		_id: 1,
	});
	for (const kind of ["component-library", "tool", undefined] as const) {
		expect(entryListSort("updated", kind)).toEqual({
			"github.pushedAt": -1,
			publishedAt: -1,
			_id: 1,
		});
	}
});

test("a list by stars falls back to newest first, and the id settles ties", () => {
	expect(entryListSort("stars", "tool")).toEqual({
		"github.stars": -1,
		publishedAt: -1,
		_id: 1,
	});
});

test("entry list filters support comma-separated category and tag values", () => {
	const filter = buildEntryListFilter({
		category: "  components, design ",
		componentLibrarySlug: "shadcn-ui",
		kind: "component",
		pricing: "free",
		q: "  button  ",
		tags: "forms, inputs",
	});

	expect(filter).toEqual({
		status: "published",
		kind: "component",
		categories: { $in: ["UI Components", "components", "Design", "design"] },
		componentLibrarySlug: "shadcn-ui",
		pricing: "free",
		$text: { $search: "button" },
		tags: { $in: ["forms", "inputs"] },
	});
});

test("entry list filters keep single categories and tags as exact matches", () => {
	expect(
		buildEntryListFilter({
			category: "UI Components",
			tags: "animated",
		})
	).toEqual({
		status: "published",
		categories: "UI Components",
		tags: "animated",
	});
});

test("the slug, the name and an old word of a category find its entries", () => {
	const categoriesOf = (category: string) =>
		buildEntryListFilter({ category }).categories;
	for (const { name, slug } of CATALOG_CATEGORIES) {
		expect(categoriesOf(name)).toBe(name);
		expect(categoriesOf(slug)).toEqual({ $in: [name, slug] });
	}
	expect(categoriesOf("cli")).toEqual({ $in: ["Developer Tools", "cli"] });
	expect(categoriesOf("Novelty")).toBe("Novelty");
});

test("every spelling of a tag filters by its main form", () => {
	for (const tags of ["agents", "AI Agents", "ai-agent, agents"]) {
		expect(buildEntryListFilter({ tags }).tags).toBe("ai-agents");
	}
	expect(buildEntryListFilter({ tags: "golang, C++" }).tags).toEqual({
		$in: ["go", "cpp"],
	});
	// Nothing is left of it, so it finds nothing instead of everything.
	expect(buildEntryListFilter({ tags: "!!" }).tags).toBe("!!");
});

test("entry list pagination converts page numbers to offsets", () => {
	expect(buildEntryListPage({ limit: 24, page: 3 })).toEqual({
		limit: 24,
		offset: 48,
		page: 3,
		skip: 48,
	});
});

test("entry list pagination preserves arbitrary offsets", () => {
	expect(buildEntryListPage({ limit: 10, page: 1, offset: 41 })).toEqual({
		limit: 10,
		offset: 41,
		page: 5,
		skip: 41,
	});
});

test("picture=real keeps entries with a real picture, not GitHub previews", () => {
	const filter = buildEntryListFilter({ kind: "tool", picture: "real" });
	expect(filter.ogImage).toEqual({
		$type: "string",
		$not: GITHUB_PREVIEW_IMAGE,
	});
	expect(
		GITHUB_PREVIEW_IMAGE.test("https://opengraph.githubassets.com/1/owner/repo")
	).toBe(true);
	expect(GITHUB_PREVIEW_IMAGE.test("https://organui.com/opengraph-image")).toBe(
		false
	);
	// Our stored copy of that preview is the same card; a stored picture is not.
	const store = "https://cdn.example.com/covers/tool/acme";
	expect(GITHUB_PREVIEW_IMAGE.test(`${store}-card.png?v=2`)).toBe(true);
	expect(GITHUB_PREVIEW_IMAGE.test(`${store}-og.png?v=2`)).toBe(false);
	expect(buildEntryListFilter({ kind: "tool" }).ogImage).toBeUndefined();
});
