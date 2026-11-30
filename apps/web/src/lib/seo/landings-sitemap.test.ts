import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fetchLandingSitemap } from "./landings-data";
import { loadSitemapExtra, loadSitemapIds } from "./sitemap-data";

const realFetch = globalThis.fetch;
const realServer = process.env.NEXT_PUBLIC_SERVER_URL;

/** Answers by path; any other path gets a 404, like an older API. */
function stubApi(answers: Record<string, unknown>) {
	globalThis.fetch = ((input: RequestInfo | URL) => {
		const url = new URL(String(input));
		const body = answers[`${url.pathname}${url.search}`];
		return Promise.resolve(
			body === undefined
				? new Response("not found", { status: 404 })
				: Response.json(body)
		);
	}) as typeof fetch;
}

beforeEach(() => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://api.test";
});

afterEach(() => {
	globalThis.fetch = realFetch;
	process.env.NEXT_PUBLIC_SERVER_URL = realServer;
});

describe("landing pages in the sitemap", () => {
	test("keeps site paths with their date and priority, drops the rest", async () => {
		stubApi({
			"/api/landings/sitemap": {
				items: [
					{
						path: "/tools/category/design",
						lastmod: "2026-02-01T00:00:00.000Z",
						priority: "0.7",
					},
					{ path: "/tools/zed/alternatives", priority: "0.5" },
					{ path: "https://elsewhere.test/x" },
					{ path: 42 },
					null,
				],
			},
		});
		expect(await fetchLandingSitemap()).toEqual([
			{
				path: "/tools/category/design",
				lastModified: "2026-02-01T00:00:00.000Z",
				priority: 0.7,
			},
			{ path: "/tools/zed/alternatives", priority: 0.5 },
		]);
	});

	test("an older API without the landing route gives no extra pages", async () => {
		stubApi({});
		expect(await fetchLandingSitemap()).toEqual([]);
		expect(await loadSitemapExtra()).toEqual([]);
	});

	test("the first extra file is always listed, more files as pages grow", async () => {
		stubApi({ "/api/sitemap.json?part=index": { counts: { tools: 1 } } });
		expect(await loadSitemapIds()).toEqual(["static", "tools-0", "extra-0"]);

		stubApi({
			"/api/sitemap.json?part=index": { counts: {} },
			"/api/landings/sitemap": {
				items: [{ path: "/mcp/category/databases", priority: "0.7" }],
			},
		});
		expect(await loadSitemapIds()).toEqual(["static", "extra-0"]);
		expect(await loadSitemapExtra()).toEqual([
			{ path: "/mcp/category/databases", priority: 0.7 },
		]);
	});
});
