import { describe, expect, test } from "bun:test";
import { listHref, pageOf, pagesOf } from "./list-pages";

describe("the pages of a list", () => {
	test("reads the page of an address", () => {
		expect(pageOf("3")).toBe(3);
		expect(pageOf(["2", "9"])).toBe(2);
		expect(pageOf("9999")).toBe(500);
	});

	test("starts at the first page without a real one", () => {
		for (const value of [undefined, "", "0", "-2", "1.5", "two"]) {
			expect(pageOf(value)).toBe(1);
		}
	});

	test("counts the pages, also of an empty list", () => {
		expect(pagesOf(24, 24)).toBe(1);
		expect(pagesOf(25, 24)).toBe(2);
		expect(pagesOf(0, 24)).toBe(1);
		expect(pagesOf(5, 0)).toBe(5);
	});

	test("keeps the filters in the address and leaves out what is empty", () => {
		expect(listHref("/projects", { category: "", q: undefined })).toBe(
			"/projects"
		);
		expect(listHref("/projects", { category: "AI", q: "a b" }, 2)).toBe(
			"/projects?category=AI&q=a+b&page=2"
		);
	});
});
