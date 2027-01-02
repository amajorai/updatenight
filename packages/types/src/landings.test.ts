import { describe, expect, test } from "bun:test";
import {
	ALTERNATIVES_MIN,
	type AlternativeCandidate,
	alternativesKey,
	alternativesPath,
	CATEGORY_LANDING_MIN_ENTRIES,
	categoryFromName,
	categoryFromSlug,
	categoryLandingPath,
	closePairs,
	countAlternatives,
	isAlternative,
	isAlternativesIndexable,
	isCategoryLandingIndexable,
	isLandingKind,
	rankAlternatives,
	selectAlternatives,
	selectSimilar,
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
	name: "Cursor",
	slug: "cursor",
	tagline: "The AI code editor",
	categories: ["Coding Assistants", "Developer Tools"],
	tags: ["code-editor", "ide", "typescript"],
};

/** A tool that shares both telling tags of the target. */
function editor(slug: string, fields: Partial<AlternativeCandidate> = {}) {
	return {
		kind: "tool",
		name: slug,
		slug,
		tagline: "Edit code",
		categories: ["Developer Tools"],
		tags: ["code-editor", "ide"],
		...fields,
	} satisfies AlternativeCandidate;
}

describe("alternatives selection", () => {
	test("same kind, shared category, published, never the entry itself", () => {
		expect(isAlternative(target, editor("zed"))).toBe(true);
		expect(isAlternative(target, editor("cursor"))).toBe(false);
		expect(isAlternative(target, editor("zed-mcp", { kind: "mcp" }))).toBe(
			false
		);
		expect(
			isAlternative(target, editor("figma", { categories: ["Design"] }))
		).toBe(false);
		expect(isAlternative(target, editor("draft", { status: "draft" }))).toBe(
			false
		);
		expect(isAlternative(target, { ...editor("x"), slug: undefined })).toBe(
			false
		);
	});

	test("a shared category or a shared language is not enough", () => {
		expect(isAlternative(target, editor("npm", { tags: [] }))).toBe(false);
		expect(
			isAlternative(target, editor("vite", { tags: ["typescript"] }))
		).toBe(false);
	});

	test("missing fields are tolerated", () => {
		expect(
			isAlternative(target, { slug: "x", categories: null, tags: null })
		).toBe(false);
		expect(selectAlternatives({ slug: "a" }, [{ slug: "b" }])).toEqual([]);
	});

	test("closest first, then tags, stars and slug, in any input order", () => {
		const candidates: AlternativeCandidate[] = [
			editor("plain-b"),
			editor("plain-a"),
			editor("known", { github: { stars: 9000 } }),
			editor("same-language", { tags: ["code-editor", "ide", "typescript"] }),
			editor("says-it", { tagline: "A code editor for teams" }),
			editor("cursor"),
			editor("draft", { status: "draft" }),
		];
		const order = (list: AlternativeCandidate[]) =>
			selectAlternatives(target, list).map((item) => item.slug);
		const expected = [
			"says-it",
			"same-language",
			"known",
			"plain-a",
			"plain-b",
		];
		expect(order(candidates)).toEqual(expected);
		expect(order([...candidates].reverse())).toEqual(expected);
	});

	test("each slug once, and the limit is kept", () => {
		const candidates = [editor("zed"), editor("zed"), editor("vim")];
		expect(
			selectAlternatives(target, candidates).map((item) => item.slug)
		).toEqual(["vim", "zed"]);
		expect(selectAlternatives(target, candidates, 1)).toHaveLength(1);
		expect(selectAlternatives(target, candidates, 0)).toHaveLength(0);
	});

	test("the tags in common are named", () => {
		const [first] = rankAlternatives(target, [editor("zed")]);
		expect(first?.match.shared).toEqual(["code-editor", "ide"]);
	});

	test("similar entries only need a category in common", () => {
		const candidates = [
			editor("npm", { tags: [] }),
			editor("vite", { tags: ["typescript"] }),
			editor("figma", { categories: ["Design"] }),
		];
		expect(selectSimilar(target, candidates).map((item) => item.slug)).toEqual([
			"vite",
			"npm",
		]);
	});

	test("catalog counts follow the same rule as the page", () => {
		const entries: AlternativeCandidate[] = [
			target,
			editor("zed"),
			editor("vim"),
			editor("npm", { tags: ["typescript"] }),
			editor("figma", { categories: ["Design"] }),
			editor("mcp-editor", { kind: "mcp" }),
			editor("draft", { status: "draft" }),
		];
		const counts = countAlternatives(entries);
		for (const entry of entries) {
			if (entry.status === "draft") {
				expect(counts.has(alternativesKey(entry))).toBe(false);
				continue;
			}
			expect(counts.get(alternativesKey(entry))).toBe(
				rankAlternatives(entry, entries).length
			);
		}
		expect(counts.get("tool/cursor")).toBe(2);
		expect(counts.get("tool/npm")).toBe(0);
		expect(closePairs(entries)).toHaveLength(3);
	});
});
