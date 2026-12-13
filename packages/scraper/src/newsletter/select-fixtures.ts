/**
 * Candidates and issue content for the newsletter tests: plain objects in
 * the shapes select.ts hands on, with fields a test overrides as needed.
 * Tests only.
 */
import type { IssueContent } from "@updatenight/types/newsletter";
import type {
	IssueCandidates,
	NewsCandidate,
	ToolCandidate,
} from "./select-score.ts";

export const SITE = "https://app.updatenight.com";

export function toolFixture(
	id: string,
	overrides: Partial<ToolCandidate> = {}
): ToolCandidate {
	return {
		entryId: `e-${id}`,
		kind: "tool",
		slug: id,
		name: `Tool ${id}`,
		tagline: `Indexes a code base so agents can search it, case ${id}.`,
		url: `${SITE}/tools/${id}`,
		image: `https://cdn.example.com/${id}.png`,
		pricing: "open-source",
		stars: 1200,
		categories: ["Developer Tools"],
		description:
			"Indexes code, docs and logs for keyword and vector search. Runs as one binary with an MCP server.",
		fresh: true,
		views: 3,
		saves: 1,
		score: 10,
		sourceKeys: [`github.com/example/${id}`],
		...overrides,
	};
}

export function newsFixture(
	id: string,
	overrides: Partial<NewsCandidate> = {}
): NewsCandidate {
	return {
		newsId: `n-${id}`,
		title: `Example Labs ships version ${id} of its agent runtime`,
		sourceName: `Outlet ${id}`,
		sourceUrl: `https://news.example.com/${id}?ref=updatenight`,
		url: `${SITE}/news#n-${id}`,
		image: `https://cdn.example.com/news-${id}.png`,
		postedAt: "2026-12-02T10:00:00.000Z",
		summary: `Example Labs released version ${id} of its runtime. It adds sandboxed tool calls.`,
		whyItMatters:
			"Teams running agents in production get sandboxed tool calls without extra setup.",
		category: "launch",
		score: 5,
		...overrides,
	};
}

export function candidatesFixture(
	overrides: Partial<IssueCandidates> = {}
): IssueCandidates {
	const kinds = ["tool", "skill", "mcp", "component-library"];
	return {
		tools: Array.from({ length: 12 }, (_, i) =>
			toolFixture(`t${i + 1}`, {
				kind: kinds[i % kinds.length] ?? "tool",
				score: 20 - i,
			})
		),
		news: Array.from({ length: 14 }, (_, i) =>
			newsFixture(`${i + 1}`, {
				title: `Story ${i + 1}: Example Labs ${["ships", "raises", "buys", "opens", "drops", "ports", "trains"][i % 7]} ${["runtime", "funding", "startup", "registry", "plugin", "compiler", "model"][i % 7]} ${i + 1}`,
				score: 14 - i,
			})
		),
		trending: [
			{
				name: "fast-index",
				description: "Search for code bases.",
				url: "https://github.com/example/fast-index",
				signal: 1240,
				videos: 5,
			},
			{
				name: "Gully Cricket",
				description: "",
				url: "https://gully.example.com",
				signal: 114,
				videos: 17,
			},
		],
		counts: { newByKind: { tool: 6, skill: 3, mcp: 2 }, news: 40 },
		...overrides,
	};
}

/** A full weekly issue: every section filled, with a sponsor. */
export function weeklyContentFixture(): IssueContent {
	const candidates = candidatesFixture();
	return {
		subject: "Example Labs ships its runtime, plus 11 new tools",
		preheader: "Also: a funding round and two MCP servers.",
		intro:
			"This week Update Night added 11 new entries. Below are the stories and tools that stood out.",
		news: candidates.news.slice(0, 7).map((story) => ({
			newsId: story.newsId,
			title: story.title,
			blurb: story.whyItMatters,
			sourceName: story.sourceName,
			sourceUrl: story.sourceUrl,
			url: story.url,
			...(story.image ? { image: story.image } : {}),
			postedAt: story.postedAt,
		})),
		tools: candidates.tools.slice(0, 6).map((tool) => ({
			entryId: tool.entryId,
			kind: tool.kind,
			slug: tool.slug,
			name: tool.name,
			tagline: tool.tagline,
			blurb: tool.tagline,
			url: tool.url,
			...(tool.image ? { image: tool.image } : {}),
			pricing: "open-source",
			stars: 34_800,
		})),
		trending: candidates.trending,
		sponsor: {
			name: "Example Cloud",
			text: "Run agents on managed sandboxes. Free for small teams.",
			url: "https://cloud.example.com/start",
		},
	};
}
