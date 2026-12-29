import { describe, expect, test } from "bun:test";
import { buildLlmsFullTxt, buildLlmsTxt, LLMS_FULL_PER_KIND } from "./llms";
import { AI_CRAWLERS, buildRobots, PRIVATE_PATHS } from "./robots";

const SITE = "https://example.test";

describe("llms.txt", () => {
	const text = buildLlmsTxt(SITE, { newsletter: true });

	test("starts with the site name and a one paragraph summary", () => {
		const lines = text.split("\n");
		expect(lines[0]).toBe("# Update Night");
		expect(lines[2]?.startsWith("> Update Night is a hub")).toBe(true);
	});

	test("links the main sections, feeds and sitemap with absolute URLs", () => {
		for (const url of [
			`${SITE}/directory`,
			`${SITE}/directory?type=tools`,
			`${SITE}/directory?type=agents`,
			`${SITE}/directory?type=skills`,
			`${SITE}/directory?type=mcp`,
			`${SITE}/directory?type=components`,
			`${SITE}/news`,
			`${SITE}/news/feed.xml`,
			`${SITE}/news/atom.xml`,
			`${SITE}/news/feed.json`,
			`${SITE}/tools/feed.xml`,
			`${SITE}/sitemap.xml`,
			`${SITE}/llms-full.txt`,
		]) {
			expect(text).toContain(`](${url})`);
		}
		expect(text).not.toContain("/admin");
		expect(text).not.toContain("/search");
	});

	test("lists the newsletter only while it is public", () => {
		expect(text).toContain(`](${SITE}/newsletter)`);
		const off = buildLlmsTxt(SITE, { newsletter: false });
		expect(off).not.toContain("newsletter");
		expect(off).not.toContain("Newsletter");
		expect(off).toContain(`](${SITE}/news)`);
	});
});

describe("llms-full.txt", () => {
	test("lists entries per section as markdown links with one line summaries", () => {
		const text = buildLlmsFullTxt(SITE, [
			{
				title: "AI tools",
				path: "/tools",
				entries: [
					{
						name: "Vector [Atlas]",
						path: "/tools/vector-atlas",
						summary: "Maps\nfor   vectors",
					},
					{ name: "  ", path: "/tools/blank" },
				],
			},
		]);
		expect(text).toContain("## AI tools");
		expect(text).toContain(`- [All ai tools](${SITE}/tools)`);
		expect(text).toContain(
			`- [Vector Atlas](${SITE}/tools/vector-atlas): Maps for vectors`
		);
		expect(text).not.toContain("/tools/blank");
	});

	test("caps each section", () => {
		const entries = Array.from({ length: LLMS_FULL_PER_KIND + 10 }, (_, i) => ({
			name: `Tool ${i}`,
			path: `/tools/t-${i}`,
		}));
		const text = buildLlmsFullTxt(SITE, [
			{ title: "AI tools", path: "/tools", entries },
		]);
		expect(text.match(/\(https:\/\/example\.test\/tools\/t-/g)).toHaveLength(
			LLMS_FULL_PER_KIND
		);
	});
});

describe("robots", () => {
	test("AI crawlers get the same open rules as everyone, private paths closed", () => {
		const robots = buildRobots({
			newsletter: false,
			siteUrl: SITE,
			newsSitemap: false,
		});
		const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
		const ai = rules.find((rule) => Array.isArray(rule.userAgent));
		expect(ai?.userAgent).toEqual(AI_CRAWLERS);
		expect(AI_CRAWLERS).toContain("GPTBot");
		expect(AI_CRAWLERS).toContain("ClaudeBot");
		expect(AI_CRAWLERS).toContain("PerplexityBot");
		for (const rule of rules) {
			expect(rule.allow).toBe("/");
			expect(rule.disallow).toEqual(PRIVATE_PATHS);
		}
		expect(PRIVATE_PATHS).toContain("/admin");
		expect(PRIVATE_PATHS).toContain("/api/");
	});

	test("lists the news sitemap only while it can hold articles", () => {
		expect(
			buildRobots({ newsletter: false, siteUrl: SITE, newsSitemap: false })
				.sitemap
		).toEqual([`${SITE}/sitemap.xml`]);
		expect(
			buildRobots({ newsletter: false, siteUrl: SITE, newsSitemap: true })
				.sitemap
		).toEqual([`${SITE}/sitemap.xml`, `${SITE}/news-sitemap.xml`]);
	});
});
