import { describe, expect, it } from "bun:test";
import { newsFixture, SITE, toolFixture } from "./select-fixtures.ts";
import {
	issueSponsor,
	newsCandidate,
	toolCandidate,
	trendingPick,
} from "./select-rows.ts";
import {
	byScore,
	kindCap,
	PER_SOURCE_CAP,
	pickWithVariety,
	rankNews,
	rankTrending,
	scoreNews,
	scoreTool,
} from "./select-score.ts";
import { entryPageUrl, safeUrl } from "./select-urls.ts";

const QUIET = {
	views: 0,
	saves: 0,
	stars: 0,
	featured: false,
	hasImage: false,
	trending: false,
};

describe("scoreTool", () => {
	it("ranks every signal above none", () => {
		const base = scoreTool(QUIET);
		expect(scoreTool({ ...QUIET, views: 10 })).toBeGreaterThan(base);
		expect(scoreTool({ ...QUIET, saves: 2 })).toBeGreaterThan(base);
		expect(scoreTool({ ...QUIET, stars: 5000 })).toBeGreaterThan(base);
		expect(scoreTool({ ...QUIET, featured: true })).toBeGreaterThan(base);
		expect(scoreTool({ ...QUIET, hasImage: true })).toBeGreaterThan(base);
		expect(scoreTool({ ...QUIET, trending: true })).toBeGreaterThan(base);
	});

	it("counts stars on a log scale, so a huge repository does not win alone", () => {
		const huge = scoreTool({ ...QUIET, stars: 200_000 });
		const read = scoreTool({ ...QUIET, views: 20, saves: 3, hasImage: true });
		expect(read).toBeGreaterThan(huge);
	});
});

describe("pickWithVariety", () => {
	it("keeps the weekly from filling with one kind", () => {
		const ordered = [
			...Array.from({ length: 6 }, (_, i) =>
				toolFixture(`m${i}`, { kind: "mcp" })
			),
			toolFixture("s1", { kind: "skill" }),
			toolFixture("t1", { kind: "tool" }),
			toolFixture("t2", { kind: "tool" }),
		];
		const picked = pickWithVariety(ordered, 6, kindCap(6));
		expect(picked).toHaveLength(6);
		expect(picked.filter((tool) => tool.kind === "mcp")).toHaveLength(3);
		expect(picked.map((tool) => tool.slug)).toContain("s1");
	});

	it("fills up whatever the kind when other kinds run out", () => {
		const ordered = Array.from({ length: 6 }, (_, i) =>
			toolFixture(`m${i}`, { kind: "mcp" })
		);
		expect(pickWithVariety(ordered, 6, kindCap(6))).toHaveLength(6);
	});
});

describe("rankNews", () => {
	it("ranks by score, newer first on a tie", () => {
		const ranked = rankNews([
			newsFixture("old", {
				score: 5,
				postedAt: "2026-12-01T00:00:00.000Z",
				title: "Alpha ships a compiler",
			}),
			newsFixture("new", {
				score: 5,
				postedAt: "2026-12-02T00:00:00.000Z",
				title: "Beta raises a round",
			}),
			newsFixture("top", {
				score: 9,
				postedAt: "2026-11-30T00:00:00.000Z",
				title: "Gamma buys a registry",
			}),
		]);
		expect(ranked.map((story) => story.newsId)).toEqual([
			"n-top",
			"n-new",
			"n-old",
		]);
	});

	it("keeps at most two stories of one outlet", () => {
		const ranked = rankNews(
			[
				"Alpha ships a compiler",
				"Beta raises a round",
				"Gamma buys a registry",
			].map((title, i) =>
				newsFixture(`${i}`, { title, sourceName: "TechCrunch", score: 9 - i })
			)
		);
		expect(ranked).toHaveLength(PER_SOURCE_CAP);
	});

	it("drops a near duplicate title of a better story", () => {
		const ranked = rankNews([
			newsFixture("a", {
				title: "OpenAI releases GPT-6 with a 1M context window",
				score: 9,
			}),
			newsFixture("b", {
				title: "OpenAI releases GPT-6, with 1M context window!",
				score: 5,
				sourceName: "Other",
			}),
			newsFixture("c", {
				title: "Mistral opens its coding model",
				score: 4,
				sourceName: "Third",
			}),
		]);
		expect(ranked.map((story) => story.newsId)).toEqual(["n-a", "n-c"]);
	});

	it("weighs pictures, why it matters, related entries and strong categories", () => {
		const plain = {
			category: "other",
			hasImage: false,
			hasWhy: false,
			related: 0,
		};
		expect(scoreNews({ ...plain, hasImage: true })).toBeGreaterThan(
			scoreNews(plain)
		);
		expect(scoreNews({ ...plain, hasWhy: true })).toBeGreaterThan(
			scoreNews(plain)
		);
		expect(scoreNews({ ...plain, related: 2 })).toBeGreaterThan(
			scoreNews(plain)
		);
		expect(scoreNews({ ...plain, category: "funding" })).toBeGreaterThan(
			scoreNews(plain)
		);
		expect(scoreNews({ ...plain, related: 50 })).toBe(
			scoreNews({ ...plain, related: 3 })
		);
	});
});

describe("rankTrending", () => {
	it("orders by signal and leaves out repositories that are tools of the issue", () => {
		const ranked = rankTrending(
			[
				{
					name: "a",
					description: "",
					url: "https://github.com/x/a",
					signal: 10,
					videos: 5,
				},
				{
					name: "b",
					description: "",
					url: "https://www.github.com/x/b/",
					signal: 90,
					videos: 5,
				},
				{
					name: "c",
					description: "",
					url: "https://github.com/x/c",
					signal: 50,
					videos: 5,
				},
			],
			[toolFixture("b", { sourceKeys: ["github.com/x/b"] })]
		);
		expect(ranked.map((row) => row.name)).toEqual(["c", "a"]);
	});

	it("byScore puts the best first", () => {
		expect(byScore([{ score: 1 }, { score: 3 }, { score: 2 }])).toEqual([
			{ score: 3 },
			{ score: 2 },
			{ score: 1 },
		]);
	});
});

describe("rows to candidates", () => {
	const entry = {
		_id: "e1",
		kind: "mcp",
		slug: "pg-mcp",
		name: "Postgres MCP",
		tagline: "",
		description: "Lets agents query Postgres safely. Read only by default.",
		ogImage: "http://insecure.example.com/a.png",
		screenshots: ["https://cdn.example.com/shot.png"],
		pricing: "unknown",
		github: { stars: 0 },
		source: { kind: "trending" },
		homepageUrl: "https://pg.example.com",
		repoUrl: "https://github.com/example/pg-mcp",
	};

	it("keeps https pictures only and falls back to the first screenshot", () => {
		const tool = toolCandidate(
			entry,
			{ fresh: true, saves: 0, views: 0 },
			SITE
		);
		expect(tool?.image).toBe("https://cdn.example.com/shot.png");
		expect(tool?.url).toBe(`${SITE}/mcp/pg-mcp`);
		expect(tool?.tagline).toBe("Lets agents query Postgres safely.");
		expect(tool?.pricing).toBeUndefined();
		expect(tool?.stars).toBeUndefined();
		expect(tool?.sourceKeys).toContain("github.com/example/pg-mcp");
	});

	it("drops a picture that is not https at all", () => {
		const tool = toolCandidate(
			{ ...entry, screenshots: ["javascript:alert(1)"] },
			{ fresh: true, saves: 0, views: 0 },
			SITE
		);
		expect(tool?.image).toBeUndefined();
	});

	it("drops a story whose outlet link is not https and tags the rest", () => {
		const row = {
			_id: "n1",
			title: "A story",
			summary: "It happened.",
			sourceName: "Outlet",
			sourceUrl: "javascript:alert(1)",
			postedAt: new Date("2026-12-02T00:00:00.000Z"),
		};
		expect(newsCandidate(row, SITE)).toBeNull();
		const story = newsCandidate(
			{ ...row, sourceUrl: "https://o.example.com/a" },
			SITE
		);
		expect(story?.sourceUrl).toBe("https://o.example.com/a?ref=updatenight");
		expect(story?.url).toBe(`${SITE}/news#n1`);
	});

	it("names the page of each kind", () => {
		expect(entryPageUrl(SITE, { kind: "tool", slug: "a" })).toBe(
			`${SITE}/tools/a`
		);
		expect(entryPageUrl(SITE, { kind: "skill", slug: "a" })).toBe(
			`${SITE}/skills/a`
		);
		expect(entryPageUrl(SITE, { kind: "component-library", slug: "a" })).toBe(
			`${SITE}/libraries/a`
		);
		expect(entryPageUrl(SITE, { kind: "component", slug: "a" })).toBeNull();
	});

	it("allows http for this machine only", () => {
		expect(safeUrl("http://localhost:4311/tools/a")).not.toBeNull();
		expect(safeUrl("http://example.com/a")).toBeNull();
		expect(safeUrl("https://user:pw@example.com/a")).toBeNull();
	});

	it("cleans a trending row and drops a description that only repeats the name", () => {
		const pick = trendingPick({
			name: "Gully Cricket",
			description: "Show HN: Gully Cricket",
			url: "https://g.example.com",
			signal: 114,
			videosFound: 17,
		});
		expect(pick).toEqual({
			name: "Gully Cricket",
			description: "",
			url: "https://g.example.com/",
			signal: 114,
			videos: 17,
		});
	});

	it("needs a name, a line and a safe link for a sponsor", () => {
		expect(
			issueSponsor({
				companyName: "Acme",
				adCopy: "Hosted agents",
				ctaUrl: "https://acme.example.com",
			})
		).toEqual({
			name: "Acme",
			text: "Hosted agents.",
			url: "https://acme.example.com/",
		});
		expect(
			issueSponsor({
				companyName: "Acme",
				adCopy: "Hosted agents",
				ctaUrl: "http://acme.example.com",
			})
		).toBeNull();
		expect(
			issueSponsor({
				companyName: "",
				adCopy: "Hosted agents",
				ctaUrl: "https://acme.example.com",
			})
		).toBeNull();
	});
});
