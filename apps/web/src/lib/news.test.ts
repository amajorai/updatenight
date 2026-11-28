import { describe, expect, test } from "bun:test";
import { formatNewsDate, withRef } from "./news";

describe("withRef", () => {
	test("adds the ref parameter and keeps the rest of the URL", () => {
		expect(withRef("https://example.com/post?id=2")).toBe(
			"https://example.com/post?id=2&ref=updatenight"
		);
	});

	test("returns a bad URL unchanged", () => {
		expect(withRef("not a url")).toBe("not a url");
	});
});

describe("formatNewsDate", () => {
	const now = new Date("2026-11-27T12:00:00.000Z");

	test("shows day and month in the current year", () => {
		expect(formatNewsDate("2026-11-03T23:30:00.000Z", now)).toBe("3 Nov");
	});

	test("adds the year for older items", () => {
		expect(formatNewsDate("2025-02-14T00:00:00.000Z", now)).toBe("14 Feb 2025");
	});

	test("returns null for an invalid date", () => {
		expect(formatNewsDate("nope", now)).toBeNull();
	});
});
