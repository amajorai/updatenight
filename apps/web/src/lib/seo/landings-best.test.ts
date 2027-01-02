import { describe, expect, test } from "bun:test";
import {
	answersJsonLd,
	buildCategoryIntro,
	type CategoryFacts,
	type CategoryLandingData,
	categoryAnswers,
	categorySearchTitle,
	type LandingEntry,
	rankingRule,
	readCategoryLanding,
} from "./landings";

const AGENTS = { name: "AI Agents", slug: "ai-agents" } as const;
const PROMISES = /leading|popular|rated|review|trusted/i;

const FACTS: CategoryFacts = {
	free: 3,
	freemium: 2,
	openSource: 5,
	paid: 0,
	topStars: [
		{ name: "Jan", slug: "jan", stars: 41_000 },
		{ name: "Ollama", slug: "ollama", stars: 9000 },
	],
	updatedAt: "2027-01-02T08:00:00.000Z",
	updatedLastMonth: 7,
	withStars: 9,
};

function item(slug: string): LandingEntry {
	return {
		categories: [],
		hasRepo: true,
		name: slug,
		openSource: true,
		pricing: "open-source",
		publishedAt: null,
		publisher: null,
		slug,
		tagline: "",
	};
}

function landing(
	fields: Partial<CategoryLandingData> = {}
): CategoryLandingData {
	return {
		category: AGENTS,
		count: 12,
		facts: FACTS,
		indexable: true,
		items: [item("jan"), item("ollama")],
		kind: "tool",
		kindTotal: 100,
		newest: [{ name: "One", slug: "one" }],
		publishers: [],
		related: [],
		...fields,
	};
}

describe("category intro", () => {
	test("counts, prices, most stars and the date", () => {
		expect(buildCategoryIntro(landing())).toBe(
			"12 AI agent tools: 5 open source, 3 free and 2 with a free plan. Most GitHub stars, with an update in the last year: Jan (41,000) and Ollama (9,000). Updated 2 Jan 2027."
		);
	});

	test("says nothing it has no data for", () => {
		expect(buildCategoryIntro(landing({ facts: null }))).toBe(
			"12 AI agent tools. Newest: One."
		);
		expect(
			buildCategoryIntro(
				landing({ count: 1, facts: null, kind: "mcp", newest: [] })
			)
		).toBe("1 MCP server in AI Agents.");
		expect(buildCategoryIntro(landing({ count: 0, kind: "skill" }))).toBe(
			"Update Night lists no published agent skills in AI Agents yet."
		);
	});
});

describe("the title for search engines", () => {
	test("claims an order by stars only when all shown have them", () => {
		expect(categorySearchTitle(landing())).toBe(
			"Best AI agent tools: top 2 by GitHub stars"
		);
		expect(
			categorySearchTitle(landing({ facts: { ...FACTS, withStars: 1 } }))
		).toBe("Best AI agent tools: 2 compared");
		expect(categorySearchTitle(landing({ facts: null }))).toBe(
			"Best AI agent tools: 2 compared"
		);
	});
});

describe("the stated order", () => {
	test("is by stars only when the API ranked them so", () => {
		expect(rankingRule(landing())).toStartWith("Ranked by GitHub stars.");
		expect(rankingRule(landing({ facts: null }))).not.toContain("stars");
	});

	test("lists of links are no last place among learning resources", () => {
		const learning = { name: "Learning", slug: "learning" } as const;
		expect(rankingRule(landing())).toContain("lists of links");
		expect(rankingRule(landing({ category: learning }))).not.toContain(
			"lists of links"
		);
	});
});

describe("answers", () => {
	test("come from the facts and nothing else", () => {
		const answers = categoryAnswers(landing());
		expect(answers.map(({ answer }) => answer)).toEqual([
			"Jan (41,000) and Ollama (9,000), of those with an update in the last year.",
			"Of the 12 on Update Night: 5 open source, 3 free and 2 with a free plan. The listings of 2 do not state a price.",
			"7 of 12 had a change in their GitHub repository in the last 30 days.",
			"One.",
			rankingRule(landing()),
		]);
		expect(JSON.stringify(answers)).not.toMatch(PROMISES);
	});

	test("none without facts or for a thin page", () => {
		expect(categoryAnswers(landing({ facts: null }))).toEqual([]);
		expect(categoryAnswers(landing({ count: 2 }))).toEqual([]);
	});

	test("are the same words in the structured data", () => {
		const answers = categoryAnswers(landing());
		const data = answersJsonLd(answers);
		expect(data["@type"]).toBe("FAQPage");
		expect(data.mainEntity).toHaveLength(answers.length);
		expect(data.mainEntity[0]?.acceptedAnswer.text).toBe(
			answers[0]?.answer as string
		);
	});
});

describe("readCategoryLanding", () => {
	test("reads the facts, and has none from an older API", () => {
		const read = (facts: unknown) =>
			readCategoryLanding({ count: 12, facts, items: [] }, "tool", AGENTS);
		expect(read(FACTS)?.facts).toEqual(FACTS);
		expect(read(undefined)?.facts).toBeNull();
		expect(read({ topStars: [{ name: "No slug", stars: 3 }] })?.facts).toEqual({
			free: 0,
			freemium: 0,
			openSource: 0,
			paid: 0,
			topStars: [],
			updatedAt: null,
			updatedLastMonth: 0,
			withStars: 0,
		});
	});
});
