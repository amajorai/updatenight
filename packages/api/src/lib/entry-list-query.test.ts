import { expect, test } from "bun:test";
import {
	buildEntryListFilter,
	buildEntryListPage,
	GITHUB_PREVIEW_IMAGE,
} from "./entry-list-query.ts";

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
		categories: { $in: ["components", "design"] },
		componentLibrarySlug: "shadcn-ui",
		pricing: "free",
		$text: { $search: "button" },
		tags: { $in: ["forms", "inputs"] },
	});
});

test("entry list filters keep single categories and tags as exact matches", () => {
	expect(
		buildEntryListFilter({
			category: "ui",
			tags: "animated",
		})
	).toEqual({
		status: "published",
		categories: "ui",
		tags: "animated",
	});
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
	expect(buildEntryListFilter({ kind: "tool" }).ogImage).toBeUndefined();
});
