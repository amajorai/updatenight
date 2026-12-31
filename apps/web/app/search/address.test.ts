import { describe, expect, it } from "bun:test";
import { searchFromAddress } from "./address";

describe("searchFromAddress", () => {
	it("reads a plain search", () => {
		expect(searchFromAddress({ q: "figma", kind: "mcp" })).toEqual({
			q: "figma",
			kind: "mcp",
		});
	});

	it("takes the first text and kind of an address that repeats them", () => {
		const search = searchFromAddress({ q: ["a", "b"], kind: ["mcp", "tool"] });
		expect(search).toEqual({ q: "a", kind: "mcp" });
	});

	it("leaves out a kind that does not exist", () => {
		const { kind } = searchFromAddress({ q: "figma", kind: "nope" });
		expect(kind).toBeUndefined();
	});

	it("searches for the first 500 characters of a long text", () => {
		expect(searchFromAddress({ q: "a".repeat(501) }).q).toHaveLength(500);
	});

	it("does not cut a long text inside an emoji", () => {
		const start = "a".repeat(499);
		expect(searchFromAddress({ q: `${start}🚀 more` }).q).toBe(start);
	});

	it("is an empty search without a text", () => {
		expect(searchFromAddress({}).q).toBe("");
	});
});
