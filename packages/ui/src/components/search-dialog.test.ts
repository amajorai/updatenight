import { describe, expect, test } from "bun:test";
import { closesSearch } from "./search-dialog";

function key(name: string, { isComposing = false, keyCode = 0 } = {}) {
	return { key: name, keyCode, nativeEvent: { isComposing } };
}

describe("keys in the search box", () => {
	test("Escape closes the search", () => {
		expect(closesSearch(key("Escape", { keyCode: 27 }))).toBe(true);
		expect(closesSearch(key("a", { keyCode: 65 }))).toBe(false);
	});

	test("Escape first cancels a word that is being built", () => {
		expect(closesSearch(key("Escape", { isComposing: true }))).toBe(false);
		// Safari ends the word before it sends the key, and marks it with 229.
		expect(closesSearch(key("Escape", { keyCode: 229 }))).toBe(false);
	});
});
