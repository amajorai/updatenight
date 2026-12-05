import { describe, expect, test } from "bun:test";
import { listPage, MAX_LIST_PAGE } from "./list-page";

describe("listPage", () => {
	test("keeps a whole page number in range", () => {
		expect(listPage(3)).toBe(3);
		expect(listPage("7")).toBe(7);
		expect(listPage(MAX_LIST_PAGE)).toBe(MAX_LIST_PAGE);
	});

	test("falls back to the first page for anything else", () => {
		for (const value of [
			0,
			-2,
			1.5,
			"abc",
			"",
			null,
			undefined,
			{},
			MAX_LIST_PAGE + 1,
		]) {
			expect(listPage(value)).toBe(1);
		}
	});
});
