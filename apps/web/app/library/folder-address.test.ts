import { describe, expect, test } from "bun:test";
import { chosenFolder, folderHref, UNSORTED } from "./folder-address";

const FOLDERS = [
	{ _id: "a1", name: "Work" },
	{ _id: "b2", name: "Later" },
];
const chosen = (query: string, unsorted: unknown[] = [1]) =>
	chosenFolder(new URLSearchParams(query), FOLDERS, unsorted);

describe("the folder in the address of Saved", () => {
	test("is the one that was chosen", () => {
		for (const folder of ["a1", "b2", UNSORTED, null]) {
			const { search } = new URL(folderHref(folder), "https://example.com");
			expect(chosen(search)).toBe(folder);
		}
	});

	test("is all saves for a folder that is gone", () => {
		expect(chosen("folder=c3")).toBeNull();
		expect(chosen("folder=")).toBeNull();
	});

	test("is all saves once everything is in a folder", () => {
		expect(chosen("folder=unsorted", [])).toBeNull();
	});
});
