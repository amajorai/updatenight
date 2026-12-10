import { describe, expect, test } from "bun:test";
import { entryPagePath } from "./entry-path.ts";

describe("entryPagePath", () => {
	test("each kind with a page gets its own section", () => {
		expect(entryPagePath({ kind: "tool", slug: "bun" })).toBe("/tools/bun");
		expect(entryPagePath({ kind: "skill", slug: "review" })).toBe(
			"/skills/review"
		);
		expect(entryPagePath({ kind: "mcp", slug: "github" })).toBe("/mcp/github");
		expect(entryPagePath({ kind: "component-library", slug: "shadcn" })).toBe(
			"/libraries/shadcn"
		);
		expect(
			entryPagePath({
				kind: "component",
				slug: "button",
				componentLibrarySlug: "shadcn",
				componentSlug: "button",
			})
		).toBe("/libraries/shadcn/button");
	});

	test("slugs are encoded", () => {
		expect(entryPagePath({ kind: "tool", slug: "one/two ?" })).toBe(
			"/tools/one%2Ftwo%20%3F"
		);
	});

	test("no page for an unknown kind or a component without its library", () => {
		expect(entryPagePath({ kind: "news", slug: "x" })).toBeNull();
		expect(entryPagePath({ kind: "component", slug: "button" })).toBeNull();
	});
});
