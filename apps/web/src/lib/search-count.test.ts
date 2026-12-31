import { describe, expect, it } from "bun:test";
import { moreResultsHref, SEARCH_LIMIT, searchCount } from "./search-count";

describe("the count over the search results", () => {
	it("is the number of results while the list holds them all", () => {
		expect(searchCount(0)).toBe("0 results");
		expect(searchCount(1)).toBe("1 result");
		expect(searchCount(SEARCH_LIMIT - 1)).toBe(`${SEARCH_LIMIT - 1} results`);
		expect(moreResultsHref(SEARCH_LIMIT - 1, "agent")).toBeNull();
	});

	it("does not call a cut list all of the results, and leads to the rest", () => {
		expect(searchCount(SEARCH_LIMIT)).toBe(`The ${SEARCH_LIMIT} best matches`);
		expect(moreResultsHref(SEARCH_LIMIT, "ai agent")).toBe(
			"/directory?q=ai+agent"
		);
		expect(moreResultsHref(SEARCH_LIMIT, "agent", "mcp")).toBe(
			"/directory?type=mcp&q=agent"
		);
		expect(moreResultsHref(SEARCH_LIMIT, "button", "component")).toBe(
			"/directory?type=components&view=all&q=button"
		);
	});

	it("asks for no more than the search API allows", () => {
		expect(SEARCH_LIMIT).toBeLessThanOrEqual(50);
	});
});
