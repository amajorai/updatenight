import { describe, expect, test } from "bun:test";
import {
	type AlternativesData,
	alternativesFromList,
	alternativesJsonLd,
	alternativesMetadata,
	alternativesTitle,
	buildAlternativesIntro,
	type CategoryLandingData,
	categoryChipHref,
	categoryLandingFromList,
	categoryLandingJsonLd,
	categoryLandingMetadata,
	joinNames,
	pricingLabel,
	readAlternatives,
	readCategoryLanding,
	readEntryNews,
	readLandingEntry,
	readPublisherEntries,
	sourceLabel,
} from "./landings";

const AGENTS = { name: "AI Agents", slug: "ai-agents" } as const;

function landing(
	fields: Partial<CategoryLandingData> = {}
): CategoryLandingData {
	return {
		kind: "tool",
		category: AGENTS,
		count: 12,
		facts: null,
		kindTotal: 100,
		indexable: true,
		items: [],
		newest: [],
		publishers: [],
		related: [],
		...fields,
	};
}

const entry = {
	slug: "cursor",
	name: "Cursor",
	tagline: "",
	pricing: "freemium",
	openSource: false,
	hasRepo: false,
	categories: ["Coding Assistants", "Developer Tools"],
	publishedAt: null,
	publisher: null,
};

function alternatives(
	fields: Partial<AlternativesData> = {}
): AlternativesData {
	return {
		kind: "tool",
		entry,
		count: 4,
		indexable: true,
		items: [],
		similar: [],
		updatedAt: null,
		...fields,
	};
}

const PRICES = ["open-source", "open-source", "free", "unknown"];

function named(...names: string[]) {
	return names.map((name, index) => ({
		...entry,
		name,
		pricing: PRICES[index] ?? "unknown",
		slug: name.toLowerCase(),
	}));
}

describe("alternatives intro", () => {
	test("says how many it compares, their prices, the closest and the date", () => {
		expect(
			buildAlternativesIntro(
				alternatives({
					items: named("Zed", "Helix", "Nova", "Vim"),
					updatedAt: "2027-01-02T08:00:00.000Z",
				})
			)
		).toBe(
			"4 tools close to Cursor: 2 open source and 1 free. Closest to Cursor: Zed, Helix and Nova. Updated 2 Jan 2027."
		);
	});

	test("says when there are more than it shows", () => {
		const data = alternatives({ count: 76, items: named("Zed", "Helix") });
		expect(buildAlternativesIntro(data)).toStartWith(
			"The 2 closest of 76 tools: 2 open source."
		);
		expect(alternativesTitle(data)).toBe(
			"Cursor alternatives: 2 tools compared"
		);
	});

	test("never calls similar entries alternatives", () => {
		const data = alternatives({
			count: 0,
			indexable: false,
			similar: named("Zed"),
		});
		expect(buildAlternativesIntro(data)).toBe(
			"No published tool on Update Night is a close match for Cursor yet. These tools are in the same categories."
		);
		expect(alternativesTitle(data)).toBe("Cursor alternatives");
	});
});

describe("readers tolerate older or partial answers", () => {
	test("category landing needs a count and items", () => {
		expect(readCategoryLanding(null, "tool", AGENTS)).toBeNull();
		expect(readCategoryLanding({ items: [] }, "tool", AGENTS)).toBeNull();
		expect(readCategoryLanding({ count: 3 }, "tool", AGENTS)).toBeNull();
		const read = readCategoryLanding(
			{
				count: 7,
				items: [{ slug: "a", name: "A" }, { slug: "b" }, "junk"],
				publishers: [{ name: "Acme", slug: "acme", count: 2 }, { name: "x" }],
				related: [
					{ name: "Automation", slug: "automation", count: 2 },
					{ name: "AI Agents", slug: "ai-agents", count: 7 },
					{ name: "Made up", slug: "made-up", count: 1 },
				],
				indexable: true,
			},
			"tool",
			AGENTS
		);
		expect(read?.items.map((item) => item.slug)).toEqual(["a"]);
		expect(read?.publishers).toEqual([
			{ name: "Acme", slug: "acme", count: 2 },
		]);
		expect(read?.related.map((item) => item.slug)).toEqual(["automation"]);
		expect(read?.kindTotal).toBeNull();
		expect(read?.newest).toEqual([]);
	});

	test("the shared thin rule decides indexing, not the answer", () => {
		const thin = readCategoryLanding(
			{ count: 4, items: [], indexable: true },
			"tool",
			AGENTS
		);
		expect(thin?.indexable).toBe(false);
		const whole = readCategoryLanding(
			{ count: 50, kindTotal: 50, items: [] },
			"mcp",
			AGENTS
		);
		expect(whole?.indexable).toBe(false);
	});

	test("an entry card from a plain catalog row", () => {
		expect(
			readLandingEntry({
				slug: "a",
				name: "A",
				pricing: "open-source",
				repoUrl: "https://github.com/a/a",
				categories: ["Design", "free text"],
				brand: { name: "Acme", slug: "acme" },
				publishedAt: "2026-05-01T00:00:00Z",
			})
		).toEqual({
			slug: "a",
			name: "A",
			tagline: "",
			pricing: "open-source",
			openSource: true,
			hasRepo: true,
			categories: ["Design"],
			publishedAt: "2026-05-01T00:00:00.000Z",
			publisher: { name: "Acme", slug: "acme" },
		});
		expect(readLandingEntry({ slug: "a" })).toBeNull();
		expect(readLandingEntry({ slug: "a", name: "A" })?.pricing).toBe("unknown");
	});

	test("category landing from the plain list keeps only that category", () => {
		const data = categoryLandingFromList(
			{
				total: 6,
				items: [
					{
						slug: "a",
						name: "A",
						categories: ["AI Agents", "Automation"],
						publishedAt: "2026-02-01T00:00:00Z",
					},
					{
						slug: "b",
						name: "B",
						categories: ["AI Agents"],
						publishedAt: "2026-03-01T00:00:00Z",
					},
					{ slug: "c", name: "C", categories: ["Design"] },
				],
			},
			"tool",
			AGENTS
		);
		expect(data.count).toBe(6);
		expect(data.indexable).toBe(true);
		expect(data.items.map((item) => item.slug)).toEqual(["a", "b"]);
		expect(data.newest.map((item) => item.slug)).toEqual(["b", "a"]);
		expect(data.related).toEqual([
			{ name: "Automation", slug: "automation", count: 1 },
		]);
		expect(data.publishers).toEqual([]);
		expect(categoryLandingFromList(undefined, "tool", AGENTS).count).toBe(0);
	});

	test("alternatives answer, and the fallback from a detail and a list", () => {
		expect(readAlternatives({ count: 2 }, "tool")).toBeNull();
		const read = readAlternatives(
			{
				entry: { slug: "cursor", name: "Cursor" },
				count: 2,
				items: [
					{ slug: "zed", name: "Zed" },
					{ slug: "cursor", name: "Cursor" },
				],
			},
			"tool"
		);
		expect(read?.items.map((item) => item.slug)).toEqual(["zed"]);
		expect(read?.indexable).toBe(false);

		const fallback = alternativesFromList(
			{
				slug: "cursor",
				name: "Cursor",
				categories: ["Developer Tools"],
				tags: ["ai-editor", "ide"],
				brand: { name: "Anysphere", slug: "anysphere" },
			},
			{
				items: [
					{
						kind: "tool",
						slug: "zed",
						name: "Zed",
						categories: ["Developer Tools"],
					},
					{
						kind: "tool",
						slug: "vim",
						name: "Vim",
						categories: ["Developer Tools"],
						tags: ["ai-editor", "ide"],
					},
					{
						kind: "tool",
						slug: "cursor",
						name: "Cursor",
						categories: ["Developer Tools"],
					},
					{
						kind: "tool",
						slug: "figma",
						name: "Figma",
						categories: ["Design"],
					},
					{
						kind: "tool",
						slug: "draft",
						name: "Draft",
						categories: ["Developer Tools"],
						status: "draft",
					},
				],
			},
			"tool",
			24
		);
		expect(fallback?.entry.publisher).toEqual({
			name: "Anysphere",
			slug: "anysphere",
		});
		// Only Vim does the same kind of work; Zed just shares the category.
		expect(fallback?.items.map((item) => item.slug)).toEqual(["vim"]);
		expect(fallback?.similar.map((item) => item.slug)).toEqual(["zed"]);
		expect(fallback?.count).toBe(1);
		expect(fallback?.indexable).toBe(false);
		expect(alternativesFromList({ slug: "x" }, {}, "tool", 24)).toBeNull();
	});

	test("news keep their outlet, when it has a name and a slug", () => {
		const items = readEntryNews({
			items: [
				{
					title: "Linked",
					sourceUrl: "https://techcrunch.com/a",
					sourceName: "TechCrunch",
					outlet: {
						name: "TechCrunch",
						slug: "techcrunch",
						logo: "https://cdn.example.com/tc.png",
					},
				},
				{
					title: "No logo",
					sourceUrl: "https://example.com/b",
					outlet: { name: "Example", slug: "example", logo: "javascript:x" },
				},
				{
					title: "Half an outlet",
					sourceUrl: "https://example.com/c",
					outlet: { name: "Example" },
				},
			],
		});
		expect(items.map((item) => item.outlet)).toEqual([
			{
				name: "TechCrunch",
				slug: "techcrunch",
				logo: "https://cdn.example.com/tc.png",
			},
			{ name: "Example", slug: "example" },
			undefined,
		]);
		expect("outlet" in (items[2] ?? {})).toBe(false);
	});

	test("news keep the id of their own page here", () => {
		const items = readEntryNews({
			items: [
				{ _id: "s1", title: "A", sourceUrl: "https://example.com/a" },
				{ title: "B", sourceUrl: "https://example.com/b" },
			],
		});
		expect(items[0]?.id).toBe("s1");
		expect("id" in (items[1] ?? {})).toBe(false);
	});

	test("news need a title and an http source", () => {
		expect(readEntryNews(undefined)).toEqual([]);
		expect(
			readEntryNews({
				items: [
					{
						title: "Launch",
						sourceUrl: "https://example.com/a",
						sourceName: "Example",
						postedAt: "2026-04-02T10:00:00Z",
					},
					{ title: "Bad link", sourceUrl: "javascript:alert(1)" },
					{ sourceUrl: "https://example.com/b" },
				],
			})
		).toEqual([
			{
				title: "Launch",
				sourceUrl: "https://example.com/a",
				sourceName: "Example",
				postedAt: "2026-04-02T10:00:00.000Z",
			},
		]);
	});

	test("publisher entries of the same kind, without the entry itself", () => {
		const rows = [
			{ kind: "tool", slug: "a", name: "A" },
			{ kind: "tool", slug: "self", name: "Self" },
			{ kind: "mcp", slug: "m", name: "M" },
		];
		expect(
			readPublisherEntries(rows, "tool", "self").map((item) => item.slug)
		).toEqual(["a"]);
		expect(readPublisherEntries({ error: "Not found" }, "tool", "x")).toEqual(
			[]
		);
	});
});

describe("labels and links", () => {
	test("pricing and source labels only restate the listing", () => {
		expect(pricingLabel("open-source")).toBe("Open source");
		expect(pricingLabel("unknown")).toBe("Not stated");
		expect(pricingLabel("")).toBe("Not stated");
		expect(sourceLabel({ openSource: true, hasRepo: true })).toBe(
			"Open source"
		);
		expect(sourceLabel({ openSource: false, hasRepo: true })).toBe(
			"Public repository"
		);
		expect(sourceLabel({ openSource: false, hasRepo: false })).toBe(
			"Not listed"
		);
	});

	test("category chips go to the landing for taxonomy categories", () => {
		expect(categoryChipHref("tool", "AI Agents")).toBe(
			"/tools/category/ai-agents"
		);
		expect(categoryChipHref("mcp", "Databases")).toBe(
			"/mcp/category/databases"
		);
		expect(categoryChipHref("tool", "old free text")).toBe(
			"/directory?type=tools&category=old+free+text"
		);
		expect(categoryChipHref("component-library", "Design")).toBe(
			"/directory?type=components&category=Design"
		);
	});

	test("joinNames", () => {
		expect(joinNames([])).toBe("");
		expect(joinNames(["a"])).toBe("a");
		expect(joinNames(["a", "b"])).toBe("a and b");
		expect(joinNames(["a", "b", "c"])).toBe("a, b and c");
	});
});

describe("metadata and structured data", () => {
	test("category landing: canonical, noindex while thin", () => {
		const meta = categoryLandingMetadata(landing());
		expect(meta.title).toBe("Best AI agent tools");
		expect(meta.alternates?.canonical).toBe("/tools/category/ai-agents");
		expect(meta.robots).toEqual({ index: true, follow: true });
		const thin = categoryLandingMetadata(landing({ indexable: false }));
		expect(thin.robots).toEqual({ index: false, follow: true });
	});

	test("alternatives: canonical, entry card, noindex while thin", () => {
		const meta = alternativesMetadata(
			alternatives({ items: named("Zed", "Helix", "Nova", "Vim") })
		);
		expect(meta.title).toBe("Cursor alternatives: 4 tools compared");
		expect(meta.alternates?.canonical).toBe("/tools/cursor/alternatives");
		expect(meta.twitter).toMatchObject({ images: ["/og/tool/cursor"] });
		expect(
			alternativesMetadata(alternatives({ indexable: false })).robots
		).toEqual({ index: false, follow: true });
	});

	test("JSON-LD lists the entries and the breadcrumb", () => {
		const [list, crumbs] = categoryLandingJsonLd(
			landing({ items: [{ ...entry, slug: "zed", name: "Zed" }] })
		);
		expect(list).toMatchObject({
			"@type": "ItemList",
			numberOfItems: 1,
			itemListElement: [{ position: 1, name: "Zed" }],
		});
		expect(String(list.itemListElement[0].url)).toEndWith("/tools/zed");
		expect(crumbs.itemListElement.map((item) => item.name)).toEqual([
			"Home",
			"Tools",
			"AI Agents",
		]);
		const [, altCrumbs] = alternativesJsonLd(alternatives());
		expect(altCrumbs.itemListElement.map((item) => item.name)).toEqual([
			"Home",
			"Tools",
			"Cursor",
			"Alternatives",
		]);
	});
});
