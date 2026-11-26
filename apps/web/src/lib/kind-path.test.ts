import { describe, expect, test } from "bun:test";
import { categoryHref, kindListingPath } from "./kind-path";

describe("kindListingPath", () => {
	test("maps every kind to its listing route", () => {
		expect(kindListingPath("tool")).toBe("/tools");
		expect(kindListingPath("skill")).toBe("/skills");
		expect(kindListingPath("mcp")).toBe("/mcp");
		expect(kindListingPath("component-library")).toBe("/libraries");
		expect(kindListingPath("component")).toBe("/libraries");
	});

	test("falls back to tools for an unknown kind", () => {
		expect(kindListingPath("other")).toBe("/tools");
	});
});

describe("categoryHref", () => {
	test("sends MCP categories to the singular route", () => {
		expect(categoryHref("mcp", "Data & files")).toBe(
			"/mcp?category=Data%20%26%20files"
		);
	});
});
