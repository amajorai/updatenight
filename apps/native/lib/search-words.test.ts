import { describe, expect, it } from "bun:test";
import { MAX_SEARCH_WORDS, searchWords } from "./search-words";

describe("searchWords", () => {
	it("reads the words of an address without spaces around them", () => {
		expect(searchWords(" pixel art ")).toBe("pixel art");
		expect(searchWords(undefined)).toBe("");
	});

	it("takes the first when the address has the name twice", () => {
		expect(searchWords(["one", "two"])).toBe("one");
		expect(searchWords([])).toBe("");
	});

	it("cuts words that the API would refuse", () => {
		expect(searchWords("a".repeat(600))).toHaveLength(MAX_SEARCH_WORDS);
	});
});
