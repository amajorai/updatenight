import { describe, expect, test } from "bun:test";
import { STATIC_SITEMAP_PATHS, siteUrlFor } from "@/src/lib/seo/sitemap";
import { SITE_URL } from "@/src/lib/site";
import { fakeFetch } from "@/src/testing/fake-fetch";
import sitemap, { dynamic, generateSitemaps } from "./sitemap";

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
		const urls = (await sitemap({ id: Promise.resolve("static") })).map(
			(item) => item.url
		);
		expect(urls).toEqual(
			STATIC_SITEMAP_PATHS.map((item) => siteUrlFor(SITE_URL, item.path))
		);
		expect(urls).toContain(`${SITE_URL}/news`);
	});

	test("a part whose data cannot be read errors instead of going out empty", async () => {
		answer(() => new Response("down", { status: 502 }));
		await expect(sitemap({ id: Promise.resolve("news-0") })).rejects.toThrow();
		await expect(sitemap({ id: Promise.resolve("tools-0") })).rejects.toThrow();

		stubApi({ "/api/sitemap.json?part=news&page=0": { error: "old API" } });
		await expect(sitemap({ id: Promise.resolve("news-0") })).rejects.toThrow(
			"without items"
		);
	});

	test("is built per request, never baked in at build time", () => {
		expect(dynamic).toBe("force-dynamic");
	});
});
