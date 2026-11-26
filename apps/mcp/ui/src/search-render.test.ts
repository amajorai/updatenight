import { expect, test } from "bun:test";
import { parseSearchResponse, renderSearchResponse } from "./search-render.ts";

test("search response parsing accepts component entries with safe optional slugs", () => {
	const parsed = parseSearchResponse({
		blurred: false,
		items: [
			{
				entryId: "entry-1",
				kind: "component",
				name: "Button",
				pricing: "open-source",
				score: 0.9,
				slug: "shadcn-button",
				tagline: "A button component",
				componentLibrarySlug: "shadcn-ui",
				componentSlug: "button",
			},
		],
		query: "button",
		total: 1,
	});

	expect(parsed?.items[0]?.kind).toBe("component");
	expect(parsed?.items[0]?.componentLibrarySlug).toBe("shadcn-ui");
});

test("selection controls escape entry content and mark selected items", () => {
	const response = parseSearchResponse({
		blurred: false,
		items: [
			{
				entryId: "entry-1",
				kind: "tool",
				name: "<script>alert(1)</script>",
				pricing: "free",
				score: 1,
				slug: "safe-tool",
				tagline: "safe tagline",
			},
		],
		query: "safe",
		total: 1,
	});

	if (!response) {
		throw new Error("valid search response should parse");
	}

	const html = renderSearchResponse(response, new Set(["entry-1"]));
	expect(html).toContain('aria-pressed="true"');
	expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
	expect(html).not.toContain("<script>");
	expect(html).toContain("Use 1 selected");
});
