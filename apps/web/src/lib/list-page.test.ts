import { describe, expect, test } from "bun:test";
import { listMoment, listPage, MAX_LIST_PAGE } from "./list-page";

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

describe("listMoment", () => {
	test("keeps an ISO date", () => {
		expect(listMoment("2026-12-31T10:00:00.000Z")).toBe(
			"2026-12-31T10:00:00.000Z"
		);
	});

	test("is nothing for anything else", () => {
		for (const value of ["soon", "", 5, null, undefined, {}]) {
			expect(listMoment(value)).toBeUndefined();
		}
	});
});
