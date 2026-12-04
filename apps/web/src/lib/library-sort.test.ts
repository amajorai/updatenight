import { describe, expect, it } from "bun:test";
import { librarySortHref, parseLibrarySort } from "./library-sort";

describe("the order of a library's components", () => {
	it("opens with the pictured components first", () => {
		expect(parseLibrarySort(undefined)).toBe("pictures");
		expect(parseLibrarySort("stars")).toBe("pictures");
		expect(parseLibrarySort("updated")).toBe("updated");
		expect(parseLibrarySort("name")).toBe("name");
	});

	it("keeps the plain address for the order the page opens in", () => {
		expect(librarySortHref("magic-ui", "pictures")).toBe("/libraries/magic-ui");
		expect(librarySortHref("magic-ui", "newest")).toBe(
			"/libraries/magic-ui?sort=newest"
		);
	});
});
