import { describe, expect, test } from "bun:test";
import { landingOverview, landingSitemapPaths } from "./landing-sitemap.ts";
import type { LandingEntryRow } from "./landings.ts";

function row(slug: string, fields: Partial<LandingEntryRow> = {}) {
	return {
		kind: "tool",
		slug,
		name: slug.toUpperCase(),
		categories: ["AI Agents"],
		...fields,
	} satisfies LandingEntryRow;
}

/** Two known tools with every fact a comparison needs. */
const comparable = ["affine", "appflowy"].map((slug) =>
	row(slug, {
		brandId: `brand-${slug}`,
		categories: ["Productivity"],
		github: {
			pushedAt: "2026-12-20T00:00:00Z",
			stars: 60_000,
			starsCheckedAt: "2026-12-30T00:00:00Z",
		},
		pricing: "open-source",
		tagline: "A knowledge base and a kanban board",
		tags: ["knowledge-base", "kanban"],
	})
);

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

	test("alternatives pages only with three close matches, other kinds ignored", () => {
		const scanner = { categories: ["Security"], tags: ["sast", "secrets"] };
		const rows = [
			row("a", scanner),
			row("b", scanner),
			row("c", scanner),
			row("d", scanner),
			row("same-category", { categories: ["Security"] }),
			row("lonely", { categories: ["Web3"] }),
			row("s1", { kind: "skill", categories: ["Web3"] }),
			row("lib", { ...scanner, kind: "component-library" }),
		];
		const paths = landingSitemapPaths(rows).map((item) => item.path);
		expect(paths).toContain("/tools/a/alternatives");
		expect(paths).toContain("/tools/d/alternatives");
		expect(paths).not.toContain("/tools/same-category/alternatives");
		expect(paths).not.toContain("/tools/lonely/alternatives");
		expect(paths).not.toContain("/skills/s1/alternatives");
		expect(paths.some((path) => path.startsWith("/libraries"))).toBe(false);
		expect([...paths].sort()).toEqual(paths);
	});

	test("comparisons of known tools, and their list", () => {
		const paths = landingSitemapPaths(comparable).map((item) => item.path);
		expect(paths).toContain("/tools/compare");
		expect(paths).toContain("/tools/compare/affine-vs-appflowy");
		expect(landingSitemapPaths([row("a")])).toEqual([]);
	});
});

describe("landing overview", () => {
	test("names the same pages as the sitemap", () => {
		const scanner = { categories: ["Security"], tags: ["sast", "secrets"] };
		const rows = [
			...comparable,
			...["a", "b", "c", "d", "e"].map((slug) => row(slug, scanner)),
			row("s", { kind: "skill" }),
		];
		const overview = landingOverview(rows);
		expect(overview.totals).toEqual({ mcp: 0, skill: 1, tool: 7 });
		expect(overview.categories).toEqual([
			{ count: 5, kind: "tool", name: "Security", slug: "security" },
		]);
		expect(overview.alternativesTotal).toBe(5);
		expect(overview.alternatives[0]).toEqual({
			count: 4,
			kind: "tool",
			name: "A",
			slug: "a",
		});
		expect(overview.comparisons).toEqual([
			{
				a: { name: "AFFINE", slug: "affine" },
				b: { name: "APPFLOWY", slug: "appflowy" },
				pair: "affine-vs-appflowy",
			},
		]);
		expect(overview.updatedAt).toBe("2026-12-30T00:00:00.000Z");
	});

	test("an empty catalog gives empty lists", () => {
		expect(landingOverview([])).toEqual({
			alternatives: [],
			alternativesTotal: 0,
			categories: [],
			comparisons: [],
			totals: { mcp: 0, skill: 0, tool: 0 },
			updatedAt: null,
		});
	});
});
