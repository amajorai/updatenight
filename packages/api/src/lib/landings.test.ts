import { describe, expect, test } from "bun:test";
import {
	ALTERNATIVES_FIELDS,
	buildAlternativesLanding,
	buildCategoryLanding,
	CATEGORY_LANDING_FIELDS,
	CATEGORY_LANDING_LIMIT,
	type LandingEntryRow,
	landingSitemapPaths,
	rankLandingRows,
} from "./landings.ts";

const AGENTS = { name: "AI Agents", slug: "ai-agents" } as const;

function row(slug: string, fields: Partial<LandingEntryRow> = {}) {
	return {
		kind: "tool",
		slug,
		name: slug.toUpperCase(),
		categories: ["AI Agents"],
		...fields,
	} satisfies LandingEntryRow;
}

describe("category landing data", () => {
	const rows = [
		row("a", {
			brandId: "b1",
			categories: ["AI Agents", "Automation"],
			publishedAt: new Date("2026-03-01T00:00:00Z"),
			uniqueViewCount: 5,
		}),
		row("b", {
			brandId: "b1",
			categories: ["AI Agents", "Automation", "Old free text"],
			publishedAt: new Date("2026-05-01T00:00:00Z"),
			pricing: "open-source",
		}),
		row("c", {
			brandId: "b2",
			categories: ["AI Agents", "Developer Tools"],
			publishedAt: "2026-04-01T00:00:00Z",
			uniqueViewCount: 5,
		}),
		row("d", { brandId: "missing-brand" }),
		row("e", { categories: ["Design"] }),
		{ kind: "tool", categories: ["AI Agents"] },
	];
	const landing = buildCategoryLanding({
		kind: "tool",
		category: AGENTS,
		kindTotal: 40,
		rows,
		brands: [
			{ _id: "b1", name: "Acme", slug: "acme" },
			{ _id: "b2", name: "Beta", slug: "beta" },
			{ _id: "b3" },
		],
	});

	test("counts only real rows of the category", () => {
		expect(landing.count).toBe(4);
		expect(landing.items.map((item) => item.slug)).not.toContain("e");
	});

	test("ranked by views, then newest, then slug", () => {
		expect(landing.items.map((item) => item.slug)).toEqual([
			"c",
			"a",
			"b",
			"d",
		]);
	});

	test("publishers and related categories come from the rows", () => {
		expect(landing.publishers).toEqual([
			{ name: "Acme", slug: "acme", count: 2 },
			{ name: "Beta", slug: "beta", count: 1 },
		]);
		expect(landing.related).toEqual([
			{ name: "Automation", slug: "automation", count: 2 },
			{ name: "Developer Tools", slug: "developer-tools", count: 1 },
		]);
		expect(landing.items.find((item) => item.slug === "b")?.categories).toEqual(
			["AI Agents", "Automation"]
		);
	});

	test("newest only from real dates", () => {
		expect(landing.newest).toEqual([
			{ name: "B", slug: "b", publishedAt: "2026-05-01T00:00:00.000Z" },
			{ name: "C", slug: "c", publishedAt: "2026-04-01T00:00:00.000Z" },
			{ name: "A", slug: "a", publishedAt: "2026-03-01T00:00:00.000Z" },
		]);
	});

	test("fields come from the data and nothing else", () => {
		const b = landing.items.find((item) => item.slug === "b");
		expect(b?.openSource).toBe(true);
		expect(b?.publisher).toEqual({ name: "Acme", slug: "acme" });
		const d = landing.items.find((item) => item.slug === "d");
		expect(d?.publisher).toBeNull();
		expect(d?.pricing).toBe("unknown");
		expect(d?.publishedAt).toBeNull();
	});

	test("an entry's own logo is read and carried to its card", () => {
		expect(CATEGORY_LANDING_FIELDS.split(" ")).toContain("logo");
		expect(ALTERNATIVES_FIELDS.split(" ")).toContain("logo");
		const logo = "https://cdn.example.com/a.png";
		const withLogo = buildCategoryLanding({
			kind: "tool",
			category: AGENTS,
			kindTotal: 40,
			rows: [row("a", { _id: "e1", logo }), row("b", { _id: "e2" })],
			brands: [],
		});
		const bySlug = (slug: string) =>
			withLogo.items.find((item) => item.slug === slug);
		expect(bySlug("a")?.logo).toBe(logo);
		expect(bySlug("b")).not.toHaveProperty("logo");
	});

	test("thin below five entries", () => {
		expect(landing.indexable).toBe(false);
		const full = buildCategoryLanding({
			kind: "tool",
			category: AGENTS,
			kindTotal: 40,
			rows: ["a", "b", "c", "d", "e"].map((slug) => row(slug)),
			brands: [],
		});
		expect(full.indexable).toBe(true);
	});

	test("the list is capped", () => {
		const many = Array.from({ length: CATEGORY_LANDING_LIMIT + 5 }, (_, i) =>
			row(`entry-${String(i).padStart(3, "0")}`)
		);
		const big = buildCategoryLanding({
			kind: "tool",
			category: AGENTS,
			kindTotal: 1000,
			rows: many,
			brands: [],
		});
		expect(big.count).toBe(CATEGORY_LANDING_LIMIT + 5);
		expect(big.items).toHaveLength(CATEGORY_LANDING_LIMIT);
	});

	test("ranking does not depend on input order", () => {
		const input = [row("y"), row("x"), row("z", { uniqueViewCount: 1 })];
		expect(rankLandingRows(input).map((item) => item.slug)).toEqual([
			"z",
			"x",
			"y",
		]);
		expect(
			rankLandingRows([...input].reverse()).map((item) => item.slug)
		).toEqual(["z", "x", "y"]);
	});
});

describe("landing sitemap", () => {
	const design = (slug: string, publishedAt?: string) =>
		row(slug, {
			categories: ["Design"],
			publishedAt: publishedAt ? new Date(publishedAt) : undefined,
		});

	test("lists category landings past the thin rule, with the newest date", () => {
		const rows = [
			design("d1", "2026-01-01T00:00:00Z"),
			design("d2", "2026-02-01T00:00:00Z"),
			design("d3"),
			design("d4"),
			design("d5"),
			...["f1", "f2", "f3", "f4", "f5", "f6"].map((slug) =>
				row(slug, { categories: ["Frontend"] })
			),
			row("x1", { categories: ["Backend"] }),
			row("x2", { categories: ["Backend", "Not in taxonomy"] }),
		];
		const paths = landingSitemapPaths(rows);
		const design5 = paths.find(
			(item) => item.path === "/tools/category/design"
		);
		expect(design5).toEqual({
			path: "/tools/category/design",
			priority: "0.7",
			lastmod: "2026-02-01T00:00:00.000Z",
		});
		const frontend = paths.find(
			(item) => item.path === "/tools/category/frontend"
		);
		expect(frontend?.lastmod).toBeUndefined();
		expect(paths.some((item) => item.path.includes("backend"))).toBe(false);
		expect(paths.some((item) => item.path.includes("not-in"))).toBe(false);
	});

	test("a category holding almost the whole kind is left out", () => {
		const rows = Array.from({ length: 10 }, (_, i) =>
			row(`m${i}`, { kind: "mcp", categories: ["MCP"] })
		);
		const paths = landingSitemapPaths(rows);
		expect(paths.some((item) => item.path === "/mcp/category/mcp")).toBe(false);
	});

	test("alternatives pages only with three alternatives, other kinds ignored", () => {
		const rows = [
			row("a", { categories: ["Security"] }),
			row("b", { categories: ["Security"] }),
			row("c", { categories: ["Security"] }),
			row("d", { categories: ["Security"] }),
			row("lonely", { categories: ["Web3"] }),
			row("s1", { kind: "skill", categories: ["Web3"] }),
			row("lib", { kind: "component-library", categories: ["Security"] }),
		];
		const paths = landingSitemapPaths(rows).map((item) => item.path);
		expect(paths).toContain("/tools/a/alternatives");
		expect(paths).toContain("/tools/d/alternatives");
		expect(paths).not.toContain("/tools/lonely/alternatives");
		expect(paths).not.toContain("/skills/s1/alternatives");
		expect(paths.some((path) => path.startsWith("/libraries"))).toBe(false);
		expect([...paths].sort()).toEqual(paths);
	});
});

describe("alternatives landing data", () => {
	const entry = row("target", {
		brandId: "b1",
		categories: ["Security", "Backend"],
		tags: ["auth"],
		repoUrl: "https://github.com/acme/target",
	});

	test("same rule and order as the shared selection, publishers attached", () => {
		const landing = buildAlternativesLanding({
			kind: "tool",
			entry,
			brands: [{ _id: "b1", name: "Acme", slug: "acme" }],
			rows: [
				row("one-category", { categories: ["Security"] }),
				row("two-categories", {
					brandId: "b1",
					categories: ["Backend", "Security"],
				}),
				row("tag-match", { categories: ["Backend"], tags: ["auth"] }),
				row("draft", { categories: ["Security"], status: "draft" }),
				row("other", { categories: ["Design"] }),
				row("target", { categories: ["Security"] }),
			],
		});
		expect(landing.items.map((item) => item.slug)).toEqual([
			"two-categories",
			"tag-match",
			"one-category",
		]);
		expect(landing.count).toBe(3);
		expect(landing.indexable).toBe(true);
		expect(landing.entry.publisher).toEqual({ name: "Acme", slug: "acme" });
		expect(landing.entry.hasRepo).toBe(true);
		expect(landing.items[0].publisher).toEqual({ name: "Acme", slug: "acme" });
		expect(landing.items[1].publisher).toBeNull();
		expect(landing.items[1].hasRepo).toBe(false);
	});

	test("thin below three alternatives", () => {
		const landing = buildAlternativesLanding({
			kind: "tool",
			entry,
			brands: [],
			rows: [row("x", { categories: ["Security"] })],
		});
		expect(landing.count).toBe(1);
		expect(landing.indexable).toBe(false);
	});
});
