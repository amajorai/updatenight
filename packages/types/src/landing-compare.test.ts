import { describe, expect, test } from "bun:test";
import {
	COMPARISONS_PER_ENTRY,
	type ComparableEntry,
	comparisonPath,
	comparisonReadings,
	comparisonSlug,
	isComparable,
	isComparison,
	selectComparisons,
} from "./landing-compare.ts";

function tool(slug: string, stars: number, fields: ComparableEntry = {}) {
	return {
		brandId: "b1",
		categories: ["Productivity"],
		github: { pushedAt: "2026-12-01T00:00:00Z", stars },
		kind: "tool",
		name: slug,
		pricing: "open-source",
		slug,
		tagline: "A CRM that sends your invoices",
		tags: ["crm", "invoicing"],
		...fields,
	} satisfies ComparableEntry;
}

describe("comparison addresses", () => {
	test("both orders give one address", () => {
		expect(comparisonSlug("b", "a")).toBe("a-vs-b");
		expect(comparisonSlug("a", "b")).toBe("a-vs-b");
		expect(comparisonPath("a-vs-b")).toBe("/tools/compare/a-vs-b");
	});

	test("an address is read at every separator", () => {
		expect(comparisonReadings("a-vs-b")).toEqual([["a", "b"]]);
		expect(comparisonReadings("a-vs-b-vs-c")).toEqual([
			["a", "b-vs-c"],
			["a-vs-b", "c"],
		]);
		for (const wrong of ["", "a", "a-vs-", "-vs-b", "a-vs-a"]) {
			expect(comparisonReadings(wrong)).toEqual([]);
		}
	});
});

describe("which tools are compared", () => {
	test("only tools with enough facts", () => {
		expect(isComparable(tool("a", 5000))).toBe(true);
		expect(isComparable(tool("a", 999))).toBe(false);
		expect(isComparable(tool("a", 5000, { pricing: "unknown" }))).toBe(false);
		expect(isComparable(tool("a", 5000, { brandId: null }))).toBe(false);
		expect(isComparable(tool("a", 5000, { kind: "mcp" }))).toBe(false);
		expect(isComparable(tool("a", 5000, { tagline: "CRM" }))).toBe(false);
		expect(isComparable(tool("a", 5000, { status: "draft" }))).toBe(false);
	});

	test("only close alternatives", () => {
		expect(isComparison(tool("a", 5000), tool("b", 5000))).toBe(true);
		expect(
			isComparison(tool("a", 5000), tool("b", 5000, { tags: ["react"] }))
		).toBe(false);
		expect(
			isComparison(tool("a", 5000), tool("b", 5000, { categories: ["Web3"] }))
		).toBe(false);
	});

	test("the best known pairs first, a few per tool, within the limit", () => {
		const tools = Array.from({ length: 12 }, (_, i) =>
			tool(`t${String(i).padStart(2, "0")}`, 50_000 - i * 1000)
		);
		const chosen = selectComparisons(tools);
		expect(chosen[0]?.pair).toBe("t00-vs-t01");
		const uses = new Map<string, number>();
		for (const { a, b, pair } of chosen) {
			const slugs = [String(a.slug), String(b.slug)];
			expect(pair).toBe(slugs.join("-vs-"));
			expect(slugs.toSorted()).toEqual(slugs);
			for (const slug of slugs) {
				uses.set(slug, (uses.get(slug) ?? 0) + 1);
			}
		}
		expect(Math.max(...uses.values())).toBe(COMPARISONS_PER_ENTRY);
		expect(new Set(chosen.map((item) => item.pair)).size).toBe(chosen.length);
		expect(selectComparisons(tools.toReversed())).toEqual(chosen);
		expect(selectComparisons(tools, 3)).toHaveLength(3);
	});

	test("a pair people search for comes first", () => {
		const chosen = selectComparisons([
			tool("big-a", 90_000),
			tool("big-b", 90_000),
			tool("unsloth", 5000),
			tool("atomic-chat", 2000),
		]);
		expect(chosen[0]?.pair).toBe("atomic-chat-vs-unsloth");
	});
});
