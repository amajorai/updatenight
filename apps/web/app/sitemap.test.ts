import { describe, expect, mock, test } from "bun:test";
import { resetCommunityCounts } from "@/src/lib/community-sections-data";
import { STATIC_SITEMAP_PATHS, siteUrlFor } from "@/src/lib/seo/sitemap";
import { SITE_URL } from "@/src/lib/site";
import { fakeFetch } from "@/src/testing/fake-fetch";

// The docs pages are made by the build, so the test brings its own two.
const DOCS_CHANGED = "2026-12-20T08:00:00.000Z";
mock.module("@/src/docs/lib/source", () => ({
	source: {
		getPages: () => [
			{ data: {}, url: "/docs" },
			{ data: { lastModified: new Date(DOCS_CHANGED) }, url: "/docs/cli" },
		],
	},
}));
const {
	default: sitemap,
	dynamic,
	generateSitemaps,
} = await import("./sitemap");

const { answer, calls } = fakeFetch({ serverUrl: "http://api.test" });

function stubApi(answers: Record<string, unknown>) {
	answer((requestUrl) => {
		const url = new URL(requestUrl);
		const body = answers[`${url.pathname}${url.search}`];
		return body === undefined
			? new Response("not found", { status: 404 })
			: Response.json(body);
	});
}

describe("sitemap files", () => {
	test("the index has a news file once the API counts news", async () => {
		stubApi({
			"/api/sitemap.json?part=index": { counts: { tools: 2, news: 2500 } },
		});
		expect(await generateSitemaps()).toEqual([
			{ id: "static" },
			{ id: "tools-0" },
			{ id: "news-0" },
			{ id: "extra-0" },
		]);
	});

	test("news-0 lists every story's own page", async () => {
		stubApi({
			"/api/sitemap.json?part=news&page=0": {
				items: [
					{
						path: "/news/6b1cc23e8bd92ad86f6a2b17",
						lastmod: "2026-12-12T10:30:43.094Z",
						priority: "0.5",
					},
				],
			},
		});
		expect(await sitemap({ id: Promise.resolve("news-0") })).toEqual([
			{
				url: `${SITE_URL}/news/6b1cc23e8bd92ad86f6a2b17`,
				lastModified: "2026-12-12T10:30:43.094Z",
				priority: 0.5,
			},
		]);
		expect(calls[0]?.url).toBe(
			"http://api.test/api/sitemap.json?part=news&page=0"
		);
	});

	test("the static file lists the pages that exist without data", async () => {
		resetCommunityCounts();
		stubApi({});
		const urls = (await sitemap({ id: Promise.resolve("static") })).map(
			(item) => item.url
		);
		const paths = [
			...STATIC_SITEMAP_PATHS.map((item) => item.path),
			"/docs",
			"/docs/cli",
		];
		expect(urls).toEqual(paths.map((path) => siteUrlFor(SITE_URL, path)));
		expect(urls).toContain(`${SITE_URL}/news`);
		// Without counts from the API, no community section is listed.
		expect(urls).not.toContain(`${SITE_URL}/stacks`);
	});

	test("the static file lists every docs page with its last change", async () => {
		resetCommunityCounts();
		stubApi({});
		const items = await sitemap({ id: Promise.resolve("static") });
		expect(items.filter((item) => item.url.includes("/docs"))).toEqual([
			{ priority: 0.5, url: `${SITE_URL}/docs` },
			{
				lastModified: DOCS_CHANGED,
				priority: 0.5,
				url: `${SITE_URL}/docs/cli`,
			},
		]);
	});

	test("the static file lists the community sections with 3 or more real entries", async () => {
		resetCommunityCounts();
		stubApi({
			"/api/community/sections": {
				counts: { events: 0, jobs: 1, projects: 3, stacks: 27, talent: 2 },
			},
		});
		const urls = (await sitemap({ id: Promise.resolve("static") })).map(
			(item) => item.url
		);
		expect(urls).toContain(`${SITE_URL}/stacks`);
		expect(urls).toContain(`${SITE_URL}/projects`);
		expect(urls).not.toContain(`${SITE_URL}/talent`);
		expect(urls).not.toContain(`${SITE_URL}/jobs`);
		expect(urls).not.toContain(`${SITE_URL}/events`);
		resetCommunityCounts();
	});

	test("the static file lists the security incidents page once it has one", async () => {
		resetCommunityCounts();
		const page = `${SITE_URL}/security`;
		const urls = async () =>
			(await sitemap({ id: Promise.resolve("static") })).map(
				(item) => item.url
			);
		stubApi({
			"/api/security-advisories": { items: [], limit: 20, page: 1, total: 0 },
		});
		expect(await urls()).not.toContain(page);
		stubApi({
			"/api/security-advisories": { items: [], limit: 20, page: 1, total: 4 },
		});
		expect(await urls()).toContain(page);
	});

	test("a part whose data cannot be read errors instead of going out empty", async () => {
		answer(() => new Response("down", { status: 502 }));
		await expect(sitemap({ id: Promise.resolve("news-0") })).rejects.toThrow();
		await expect(sitemap({ id: Promise.resolve("tools-0") })).rejects.toThrow();
		await expect(sitemap({ id: Promise.resolve("extra-0") })).rejects.toThrow();

		stubApi({ "/api/sitemap.json?part=news&page=0": { error: "old API" } });
		await expect(sitemap({ id: Promise.resolve("news-0") })).rejects.toThrow(
			"without items"
		);
	});

	test("is built per request, never baked in at build time", () => {
		expect(dynamic).toBe("force-dynamic");
	});
});
