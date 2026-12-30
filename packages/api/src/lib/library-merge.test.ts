import { describe, expect, it } from "bun:test";
import { libraryItemInput, type StoredLibraryItem } from "./library-items.ts";
import { mergeLibraryItem } from "./library-merge.ts";

const item: StoredLibraryItem = {
	_id: "66dd00000000000000000001",
	imageUrl: null,
	note: "Read later.",
	selection: null,
	source: "popup",
	tags: ["python"],
	title: "uv",
	type: "repo",
	url: "https://github.com/astral-sh/uv",
};

const input = (overrides: Record<string, unknown> = {}) =>
	libraryItemInput.parse({
		note: "",
		source: "popup",
		tags: [],
		title: "Another title",
		type: "tool",
		url: "https://github.com/astral-sh/uv",
		...overrides,
	});

describe("a second save of one page", () => {
	it("adds new tags and puts the new note under the old one", () => {
		const merge = mergeLibraryItem(
			item,
			input({ note: "Use it in CI.", tags: ["python", "ci"] })
		);
		expect(merge).toEqual({
			notAdded: [],
			set: { note: "Read later.\n\nUse it in CI.", tags: ["python", "ci"] },
		});
	});

	it("does not repeat the old note when the new one goes on from it", () => {
		expect(
			mergeLibraryItem(item, input({ note: "Read later. Ask Ben." })).set
		).toEqual({ note: "Read later. Ask Ben." });
	});

	it("writes nothing when the save has all of it", () => {
		expect(
			mergeLibraryItem(item, input({ note: "Read later.", tags: ["python"] }))
		).toEqual({ notAdded: [], set: null });
		expect(
			mergeLibraryItem(
				item,
				input({ note: "Found on https://a.example/", source: "context-link" })
			).set
		).toBeNull();
	});

	it("takes the first picture as picture and cover, and names a second one", () => {
		const picture = "https://cdn.example.test/one.png";
		const body = input({ cover: picture, imageUrl: picture });
		expect(mergeLibraryItem(item, body).set).toEqual({
			cover: picture,
			imageUrl: picture,
		});
		const other = "https://cdn.example.test/two.png";
		expect(mergeLibraryItem({ ...item, imageUrl: other }, body)).toEqual({
			notAdded: ["image"],
			set: null,
		});
	});

	it("names what has no room and keeps the old text whole", () => {
		const full = {
			...item,
			note: "n".repeat(9995),
			tags: Array.from({ length: 29 }, (_, n) => `tag-${n}`),
		};
		const merge = mergeLibraryItem(
			full,
			input({ note: "Use it in CI.", tags: ["ci", "build"] })
		);
		expect(merge.notAdded).toEqual(["tags", "note"]);
		expect(merge.set).toEqual({ tags: [...full.tags, "ci"] });
	});
});
