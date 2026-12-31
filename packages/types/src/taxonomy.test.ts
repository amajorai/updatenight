import { describe, expect, test } from "bun:test";
import {
	CATALOG_CATEGORIES,
	catalogCategoryName,
	categorySlug,
	dealCategorySlug,
	isCatalogCategory,
	normalizeCategories,
	normalizeCategory,
	storedDealCategories,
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
		expect(normalizeCategory("Android Apps")).toBe("Mobile Apps");
		expect(normalizeCategory("mobile development")).toBe("Mobile");
	});

	test("the category slugs of the first API still have a category", () => {
		const old =
			"agent-framework typescript python llm embedding vector-db rag mcp-server cli sdk ui testing observability deployment fine-tuning data multimodal voice code-gen search";
		for (const slug of old.split(" ")) {
			expect(normalizeCategory(slug), slug).not.toBeNull();
		}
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
});

describe("deal categories", () => {
	test("gives the directory slug for the name and the slug of each category", () => {
		for (const { name, slug } of CATALOG_CATEGORIES) {
			expect(dealCategorySlug(name)).toBe(slug);
			expect(dealCategorySlug(slug)).toBe(slug);
			expect(catalogCategoryName(slug)).toBe(name);
		}
	});

	test("maps the old slugs of the deals page and keeps any other category", () => {
		expect(dealCategorySlug("ai")).toBe("ai-agents");
		expect(dealCategorySlug("dev-tools")).toBe("developer-tools");
		expect(dealCategorySlug("hosting")).toBe("devops-and-cloud");
		expect(dealCategorySlug("Food & drink")).toBe("food-and-drink");
		expect(dealCategorySlug("C++")).toBe("c");
		expect(dealCategorySlug("constructor")).toBe("constructor");
		expect(dealCategorySlug("书")).toBe("书");
		expect(catalogCategoryName("fashion")).toBeUndefined();
	});

	test("lists every way a stored deal can write a category", () => {
		expect(storedDealCategories("developer-tools").sort()).toEqual([
			"Developer Tools",
			"dev-tools",
			"developer-tools",
		]);
		expect(storedDealCategories("fashion")).toEqual(["fashion"]);
	});
});
