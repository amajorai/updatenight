import { describe, expect, test } from "bun:test";
import { closesSearch, rowAfter } from "./search-dialog";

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

describe("arrows under the search box", () => {
	test("down goes from the box to the first row and on to the last", () => {
		expect(rowAfter("ArrowDown", -1, 3)).toBe(0);
		expect(rowAfter("ArrowDown", 1, 3)).toBe(2);
		expect(rowAfter("ArrowDown", 2, 3)).toBeNull();
		expect(rowAfter("ArrowDown", -1, 0)).toBeNull();
	});

	test("up goes back to the box, and stays there", () => {
		expect(rowAfter("ArrowUp", 2, 3)).toBe(1);
		expect(rowAfter("ArrowUp", 0, 3)).toBe(-1);
		expect(rowAfter("ArrowUp", -1, 3)).toBeNull();
	});
});
