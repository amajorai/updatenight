import { describe, expect, test } from "bun:test";
import {
	isFound,
	SHORTCUT_IDS,
	shortcutOf,
	shortcutTo,
	withKeys,
} from "./list";

/** The shortcuts the page itself listens to; the others have their own place. */
const ON_THE_PAGE = SHORTCUT_IDS.filter((id) => shortcutOf(id).scope !== "own");

describe("the list of shortcuts", () => {
	test("gives each key of the page to one shortcut", () => {
		const keys = ON_THE_PAGE.flatMap((id) => [...shortcutOf(id).keys]);
		expect(new Set(keys).size).toBe(keys.length);
	});

	test("has no key that also starts a sequence", () => {
		const keys = ON_THE_PAGE.flatMap((id) => [...shortcutOf(id).keys]);
		const starts = keys
			.filter((one) => one.includes(" "))
			.map((one) => one.split(" ")[0] ?? "");
		expect(keys.filter((one) => starts.includes(one))).toEqual([]);
	});

	test("says each thing once in a group", () => {
		const lines = SHORTCUT_IDS.map(
			(id) => `${shortcutOf(id).group}: ${shortcutOf(id).label}`
		);
		expect(new Set(lines).size).toBe(lines.length);
	});

	test("knows which shortcut opens a page", () => {
		expect(shortcutTo("/news")).toBe("go.news");
		expect(shortcutTo("/terms")).toBeUndefined();
	});

	test("puts the keys behind the words of a button", () => {
		expect(withKeys("Save", "item.save")).toBe("Save (S)");
		expect(withKeys("Search", "search", true)).toBe("Search (⌘K)");
	});

	test("finds a shortcut by its words, its group or its keys", () => {
		expect(isFound("go.news", "news")).toBe(true);
		expect(isFound("go.news", "G then")).toBe(true);
		expect(isFound("go.news", "go stories")).toBe(true);
		expect(isFound("go.news", "like")).toBe(false);
		expect(isFound("item.like", "heart")).toBe(true);
	});
});
