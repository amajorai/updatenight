import { describe, expect, test } from "bun:test";
import {
	buildComparisonIntro,
	buildComparisonsIntro,
	comparisonJsonLd,
	comparisonMetadata,
	comparisonRows,
	comparisonsMetadata,
	comparisonsOf,
	isComparisonIndexable,
	readComparison,
	readOverview,
} from "./landings-compare";

const DATE = "2027-01-02T08:00:00.000Z";

function side(slug: string, fields: Record<string, unknown> = {}) {
	return {
		_id: slug,
		categories: ["Developer Tools"],
		description: `What ${slug} does.`,
		github: { pushedAt: DATE, stars: 41_000 },
		hasRepo: true,
		homepageUrl: "https://example.com",
		keyFeatures: ["Fast"],
		name: slug.toUpperCase(),
		openSource: true,
		pricing: "open-source",
		publishedAt: DATE,
		slug,
		tagline: `The ${slug} tagline`,
		...fields,
	};
}

const ANSWER = {
	a: side("jan"),
	b: side("lms", {
		github: { stars: 9000 },
		homepageUrl: "javascript:alert(1)",
		openSource: false,
		pricing: "freemium",
		pricingNotes: "Free for one person.",
	}),
	pair: "jan-vs-lms",
	shared: ["local-llm"],
	updatedAt: DATE,
};

function comparison() {
	const data = readComparison(ANSWER);
	if (!data) {
		throw new Error("The answer did not read");
	}
	return data;
}

describe("a comparison", () => {
	test("reads both sides and refuses half an answer", () => {
		const data = comparison();
		expect(data.a.homepageUrl).toBe("https://example.com");
		expect(data.b.homepageUrl).toBe("");
		expect(readComparison({ ...ANSWER, b: {} })).toBeNull();
		expect(readComparison({ error: "Not found" })).toBeNull();
	});

	test("the intro states the price, the stars and the date", () => {
		expect(buildComparisonIntro(comparison())).toBe(
			"JAN is open source and has 41,000 GitHub stars. LMS has a free plan and has 9,000 GitHub stars. Updated 2 Jan 2027."
		);
	});

	test("the table names what a listing does not say", () => {
		const rows = new Map(
			comparisonRows(comparison()).map((row) => [row.label, row])
		);
		expect(rows.get("Price")).toMatchObject({
			a: "Open source",
			b: "Freemium. Free for one person.",
		});
		expect(rows.get("Last change in the repository")).toMatchObject({
			a: "2 Jan 2027",
			b: "Not known",
		});
		expect(rows.get("Publisher")?.a).toBe("Not listed");
	});

	test("one canonical address; noindex outside the set", () => {
		const data = comparison();
		const meta = comparisonMetadata(data, true);
		expect(meta.title).toBe("JAN vs LMS: price, GitHub stars, features");
		expect(meta.alternates?.canonical).toBe("/tools/compare/jan-vs-lms");
		expect(meta.robots).toEqual({ index: true, follow: true });
		expect(comparisonMetadata(data, false).robots).toEqual({
			index: false,
			follow: true,
		});
		const [list, crumbs] = comparisonJsonLd(data);
		expect(list.numberOfItems).toBe(2);
		expect(crumbs.itemListElement.map((item) => item.name)).toEqual([
			"Home",
			"Tools",
			"Comparisons",
			"JAN vs LMS",
		]);
	});
});

const OVERVIEW = {
	alternatives: [
		{ count: 4, kind: "tool", name: "Jan", slug: "jan" },
		{ count: 4, kind: "made-up", name: "X", slug: "x" },
	],
	alternativesTotal: 9,
	categories: [],
	comparisons: [
		{
			a: { name: "Jan", slug: "jan" },
			b: { name: "LMS", slug: "lms" },
			pair: "jan-vs-lms",
		},
		{
			a: { name: "Vim", slug: "vim" },
			b: { name: "Zed", slug: "zed" },
			pair: "vim-vs-zed",
		},
		{ pair: "broken" },
	],
	totals: { mcp: 1, skill: 2, tool: 3 },
	updatedAt: DATE,
};

describe("the overview", () => {
	test("keeps only whole rows of kinds with landing pages", () => {
		const overview = readOverview(OVERVIEW);
		expect(overview?.alternatives.map((item) => item.slug)).toEqual(["jan"]);
		expect(overview?.comparisons).toHaveLength(2);
		expect(overview?.totals.tool).toBe(3);
		expect(readOverview({ error: "Not found" })).toBeNull();
	});

	test("finds the comparisons of a tool, without the one shown", () => {
		const overview = readOverview(OVERVIEW);
		const pairs = (slugs: string[], except?: string) =>
			comparisonsOf(overview, slugs, except).map((item) => item.pair);
		expect(pairs(["jan"])).toEqual(["jan-vs-lms"]);
		expect(pairs(["jan", "zed"], "jan-vs-lms")).toEqual(["vim-vs-zed"]);
		expect(comparisonsOf(null, ["jan"])).toEqual([]);
	});

	test("decides which comparisons are indexed", () => {
		const overview = readOverview(OVERVIEW);
		expect(isComparisonIndexable(overview, "jan-vs-lms")).toBe(true);
		expect(isComparisonIndexable(overview, "jan-vs-zed")).toBe(false);
		// A short failure of the API takes nothing out of the index.
		expect(isComparisonIndexable(null, "jan-vs-zed")).toBe(true);
	});

	test("the list states how many pairs, and is not indexed empty", () => {
		const overview = readOverview(OVERVIEW);
		expect(buildComparisonsIntro(overview)).toBe(
			"2 pairs of similar tools side by side: price, source code, GitHub stars and last update. Updated 2 Jan 2027."
		);
		expect(comparisonsMetadata(overview).robots).toMatchObject({ index: true });
		expect(
			comparisonsMetadata(readOverview({ ...OVERVIEW, comparisons: [] })).robots
		).toMatchObject({ index: false });
	});
});
