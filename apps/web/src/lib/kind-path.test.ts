import { describe, expect, test } from "bun:test";
import { categoryHref, kindListingPath } from "./kind-path";

describe("kindListingPath", () => {
	test("maps every kind to its directory filter", () => {
		expect(kindListingPath("tool")).toBe("/directory?type=tools");
		expect(kindListingPath("skill")).toBe("/directory?type=skills");
		expect(kindListingPath("mcp")).toBe("/directory?type=mcp");
		expect(kindListingPath("component-library")).toBe(
			"/directory?type=components"
		);
		expect(kindListingPath("component")).toBe("/directory?type=components");
	});

	test("falls back to tools for an unknown kind", () => {
		expect(kindListingPath("other")).toBe("/directory?type=tools");
	});
});

describe("categoryHref", () => {
	test("keeps the type and encodes the category", () => {
		expect(categoryHref("mcp", "Data & files")).toBe(
			"/directory?type=mcp&category=Data+%26+files"
		);
	});
});
