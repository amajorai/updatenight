import { describe, expect, test } from "bun:test";
import {
	CATALOG_CATEGORIES,
	categorySlug,
	isCatalogCategory,
	normalizeCategories,
	normalizeCategory,
	normalizeTags,
	toTag,
} from "./taxonomy.ts";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe("taxonomy", () => {
	test("has 20 to 28 categories with unique kebab-case slugs", () => {
		expect(CATALOG_CATEGORIES.length).toBeGreaterThanOrEqual(20);
		expect(CATALOG_CATEGORIES.length).toBeLessThanOrEqual(28);
		const slugs = CATALOG_CATEGORIES.map((category) => category.slug);
		expect(new Set(slugs).size).toBe(slugs.length);
		for (const slug of slugs) {
			expect(slug).toMatch(SLUG_RE);
		}
	});

	test("every category maps onto itself by name and by slug", () => {
		for (const category of CATALOG_CATEGORIES) {
			expect(normalizeCategory(category.name)).toBe(category.name);
			expect(normalizeCategory(category.slug)).toBe(category.name);
			expect(categorySlug(category.name)).toBe(category.slug);
		}
	});

	test("case, punctuation and plurals do not matter", () => {
		expect(normalizeCategory("LLM")).toBe("LLMs and Models");
		expect(normalizeCategory("llm")).toBe("LLMs and Models");
		expect(normalizeCategory("  Developer tools ")).toBe("Developer Tools");
		expect(normalizeCategory("code-gen")).toBe("Coding Assistants");
		expect(normalizeCategory("CI/CD Automation")).toBe("DevOps and Cloud");
		expect(normalizeCategory("DevOps & Cloud")).toBe("DevOps and Cloud");
		expect(normalizeCategory("vector-db")).toBe("RAG and Search");
		expect(normalizeCategory("Agent Frameworks")).toBe("AI Agents");
		expect(normalizeCategory("Database")).toBe("Databases");
		expect(normalizeCategory("MCP Servers")).toBe("MCP");
	});

	test("returns null for values with no deterministic match", () => {
		expect(normalizeCategory("Novelty")).toBeNull();
		expect(normalizeCategory("")).toBeNull();
		expect(isCatalogCategory("Novelty")).toBe(false);
		expect(isCatalogCategory("Security")).toBe(true);
	});

	test("normalizeCategories dedupes, caps at three and reports leftovers", () => {
		expect(
			normalizeCategories([
				"LLM",
				"llm",
				"Novelty",
				"React",
				"Security",
				"Database",
			])
		).toEqual({
			categories: ["LLMs and Models", "Frontend", "Security"],
			unmatched: ["Novelty"],
		});
	});

	test("tags are lower-case kebab-case, deduplicated, at most eight", () => {
		expect(toTag("Claude Code")).toBe("claude-code");
		expect(toTag("  C++ / Rust ")).toBe("c-rust");
		expect(
			normalizeTags(["A", "a", "B c", "d", "e", "f", "g", "h", "i", "j"])
		).toEqual(["a", "b-c", "d", "e", "f", "g", "h", "i"]);
	});
});
