import { describe, expect, test } from "bun:test";
import {
	ALTERNATIVES_MIN,
	alternativesPath,
	CATEGORY_LANDING_MIN_ENTRIES,
	categoryFromName,
	categoryFromSlug,
	categoryLandingPath,
	countAlternatives,
	isAlternative,
	isAlternativesIndexable,
	isCategoryLandingIndexable,
	isLandingKind,
	selectAlternatives,
} from "./landings.ts";

describe("category slugs", () => {
	test("a taxonomy slug gives its category", () => {
		expect(categoryFromSlug("ai-agents")).toEqual({
			name: "AI Agents",
			slug: "ai-agents",
		});
	});

	test("case, encoding, spaces and separators are normalised", () => {
		for (const input of [
			"AI-Agents",
			"ai%20agents",
			"AI%20Agents",
			" ai_agents ",
			"-ai--agents-",
		]) {
			expect(categoryFromSlug(input)?.slug).toBe("ai-agents");
		}
	});

	test("unknown or malformed slugs give null", () => {
		expect(categoryFromSlug("not-a-category")).toBeNull();
		expect(categoryFromSlug("")).toBeNull();
		expect(categoryFromSlug("%E0%A4%A")).toBeNull();
	});

	test("only exact taxonomy names map back to a category", () => {
		expect(categoryFromName("Developer Tools")?.slug).toBe("developer-tools");
		expect(categoryFromName("developer tools")).toBeNull();
		expect(categoryFromName("Some old category")).toBeNull();
	});

	test("paths per kind", () => {
		expect(categoryLandingPath("tool", "ai-agents")).toBe(
			"/tools/category/ai-agents"
		);
		expect(categoryLandingPath("mcp", "databases")).toBe(
			"/mcp/category/databases"
		);
		expect(alternativesPath("skill", "pdf tools")).toBe(
			"/skills/pdf%20tools/alternatives"
		);
		expect(isLandingKind("tool")).toBe(true);
		expect(isLandingKind("component-library")).toBe(false);
	});
});

describe("thin page rules", () => {
	test("a category landing needs the minimum number of entries", () => {
		expect(CATEGORY_LANDING_MIN_ENTRIES).toBe(5);
		expect(isCategoryLandingIndexable(4, 100)).toBe(false);
		expect(isCategoryLandingIndexable(5, 100)).toBe(true);
		expect(isCategoryLandingIndexable(0)).toBe(false);
		expect(isCategoryLandingIndexable(Number.NaN)).toBe(false);
	});

	test("a category holding almost the whole kind repeats the list", () => {
		expect(isCategoryLandingIndexable(95, 100)).toBe(false);
		expect(isCategoryLandingIndexable(90, 100)).toBe(false);
		expect(isCategoryLandingIndexable(89, 100)).toBe(true);
	});

	test("without a kind total only the minimum counts", () => {
		expect(isCategoryLandingIndexable(6)).toBe(true);
		expect(isCategoryLandingIndexable(6, null)).toBe(true);
		expect(isCategoryLandingIndexable(6, 0)).toBe(true);
	});

	test("alternatives pages need three real alternatives", () => {
		expect(ALTERNATIVES_MIN).toBe(3);
		expect(isAlternativesIndexable(2)).toBe(false);
		expect(isAlternativesIndexable(3)).toBe(true);
	});
});

const target = {
	kind: "tool",
	slug: "cursor",
	categories: ["Coding Assistants", "Developer Tools"],
	tags: ["ide", "editor"],
};

describe("alternatives selection", () => {
	test("same kind, shared category, published, never the entry itself", () => {
		expect(isAlternative(target, { ...target })).toBe(false);
		expect(
			isAlternative(target, {
				kind: "tool",
				slug: "zed",
				categories: ["Developer Tools"],
			})
		).toBe(true);
		expect(
			isAlternative(target, {
				kind: "mcp",
				slug: "zed-mcp",
				categories: ["Developer Tools"],
			})
		).toBe(false);
		expect(
			isAlternative(target, {
				kind: "tool",
				slug: "figma",
				categories: ["Design"],
			})
		).toBe(false);
		expect(
			isAlternative(target, {
				kind: "tool",
				slug: "draft-tool",
				categories: ["Developer Tools"],
				status: "draft",
			})
		).toBe(false);
		expect(
			isAlternative(target, { kind: "tool", categories: ["Developer Tools"] })
		).toBe(false);
	});

	test("missing fields are tolerated", () => {
		expect(
			isAlternative(target, { slug: "x", categories: null, tags: null })
		).toBe(false);
		expect(selectAlternatives({ slug: "a" }, [{ slug: "b" }])).toEqual([]);
	});

	test("ranked by shared categories, shared tags, date, then slug", () => {
		const candidates = [
			{
				kind: "tool",
				slug: "b-old",
				categories: ["Developer Tools"],
				publishedAt: "2026-01-01T00:00:00.000Z",
			},
			{
				kind: "tool",
				slug: "a-new",
				categories: ["Developer Tools"],
				publishedAt: "2026-06-01T00:00:00.000Z",
			},
			{
				kind: "tool",
				slug: "both",
				categories: ["Developer Tools", "Coding Assistants"],
				publishedAt: "2025-01-01T00:00:00.000Z",
			},
			{
				kind: "tool",
				slug: "tagged",
				categories: ["Coding Assistants"],
				tags: ["editor"],
				publishedAt: "2025-01-01T00:00:00.000Z",
			},
			{ kind: "tool", slug: "same-day-b", categories: ["Developer Tools"] },
			{ kind: "tool", slug: "same-day-a", categories: ["Developer Tools"] },
			{ kind: "tool", slug: "cursor", categories: ["Developer Tools"] },
			{
				kind: "tool",
				slug: "draft",
				categories: ["Developer Tools"],
				status: "draft",
			},
		];
		const order = (list: typeof candidates) =>
			selectAlternatives(target, list).map((item) => item.slug);
		const expected = [
			"both",
			"tagged",
			"a-new",
			"b-old",
			"same-day-a",
			"same-day-b",
		];
		expect(order(candidates)).toEqual(expected);
		expect(order([...candidates].reverse())).toEqual(expected);
	});

	test("each slug once, and the limit is kept", () => {
		const candidates = [
			{ kind: "tool", slug: "zed", categories: ["Developer Tools"] },
			{ kind: "tool", slug: "zed", categories: ["Developer Tools"] },
			{ kind: "tool", slug: "vim", categories: ["Developer Tools"] },
		];
		expect(
			selectAlternatives(target, candidates).map((item) => item.slug)
		).toEqual(["vim", "zed"]);
		expect(selectAlternatives(target, candidates, 1)).toHaveLength(1);
		expect(selectAlternatives(target, candidates, 0)).toHaveLength(0);
	});

	test("catalog counts follow the same rule", () => {
		const counts = countAlternatives([
			{ kind: "tool", slug: "a", categories: ["Design", "Frontend"] },
			{ kind: "tool", slug: "b", categories: ["Design"] },
			{ kind: "tool", slug: "c", categories: ["Frontend"] },
			{ kind: "tool", slug: "d", categories: ["Frontend", "Design"] },
			{ kind: "tool", slug: "e", categories: ["Backend"] },
			{ kind: "mcp", slug: "m", categories: ["Design"] },
			{
				kind: "tool",
				slug: "f",
				categories: ["Design"],
				status: "draft",
			},
		]);
		expect(counts.get("tool/a")).toBe(3);
		expect(counts.get("tool/b")).toBe(2);
		expect(counts.get("tool/c")).toBe(2);
		expect(counts.get("tool/e")).toBe(0);
		expect(counts.get("mcp/m")).toBe(0);
		expect(counts.has("tool/f")).toBe(false);
	});
});
