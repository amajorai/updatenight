import { describe, expect, test } from "bun:test";
import {
	buildCategoryLanding,
	CATEGORY_LANDING_LIMIT,
	rankLandingRows,
} from "./landing-category.ts";
import {
	ALTERNATIVES_FIELDS,
	CATEGORY_LANDING_FIELDS,
	type LandingEntryRow,
} from "./landings.ts";

const NOW = new Date("2027-01-02T00:00:00Z");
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
		now: NOW,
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

	test("without stars: views, then newest, then slug", () => {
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

	test("most stars first; stale, private and list entries after", () => {
		const github = (stars: number, pushedAt = "2026-12-20T00:00:00Z") => ({
			github: { pushedAt, stars },
		});
		const input = [
			row("private", { uniqueViewCount: 900 }),
			row("stale", github(90_000, "2024-01-01T00:00:00Z")),
			row("list", { ...github(80_000), tagline: "A curated list of agents" }),
			row("small", github(10)),
			row("big", github(5000)),
		];
		const order = (rows: LandingEntryRow[], category = "ai-agents") =>
			rankLandingRows(rows, category, NOW).map((item) => item.slug);
		const expected = ["big", "small", "stale", "list", "private"];
		expect(order(input)).toEqual(expected);
		expect(order([...input].reverse())).toEqual(expected);
		expect(order(input, "learning")[0]).toBe("list");
	});

	test("the facts are counted over the whole category", () => {
		const facts = buildCategoryLanding({
			kind: "tool",
			category: AGENTS,
			kindTotal: 40,
			now: NOW,
			brands: [],
			rows: [
				row("a", {
					pricing: "open-source",
					github: {
						pushedAt: "2026-12-20T00:00:00Z",
						stars: 50,
						starsCheckedAt: "2027-01-01T05:00:00Z",
					},
				}),
				row("b", {
					pricing: "open-source",
					github: { pushedAt: "2026-06-01T00:00:00Z", stars: 70 },
				}),
				row("c", { pricing: "free" }),
				row("d", { pricing: "unknown" }),
			],
		}).facts;
		expect(facts).toEqual({
			free: 1,
			freemium: 0,
			openSource: 2,
			paid: 0,
			topStars: [
				{ name: "B", slug: "b", stars: 70 },
				{ name: "A", slug: "a", stars: 50 },
			],
			updatedAt: "2027-01-01T05:00:00.000Z",
			updatedLastMonth: 1,
			withStars: 2,
		});
	});
});
