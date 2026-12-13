import { describe, expect, test } from "bun:test";
import { SITE_URL } from "@/src/lib/site";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { assertWellFormedXml } from "@/src/testing/well-formed-xml";
import { dynamic, GET } from "./route";

const { answer, calls } = fakeFetch({ serverUrl: "http://api.test" });

const HOUR = 60 * 60 * 1000;

function hoursAgo(hours: number): string {
	return new Date(Date.now() - hours * HOUR).toISOString();
}

describe("/news-sitemap.xml", () => {
	test("lists the news item pages of the last 48 hours with their news tags", async () => {
		answer(() =>
			Response.json({
				items: [
					{
						id: "6b1cc23e8bd92ad86f6a2b17",
						postedAt: hoursAgo(2),
						title: "TRACE Act & AI models",
					},
					{
						id: "6b1cc2428bd92ad86f6a2b35",
						postedAt: hoursAgo(60),
						title: "Old",
					},
				],
			})
		);
		const response = await GET();
		expect(response.status).toBe(200);
		expect(calls[0]?.url).toBe("http://api.test/api/sitemap.json?part=news");
		const xml = await response.text();
		expect(xml).toContain(
			`<loc>${SITE_URL}/news/6b1cc23e8bd92ad86f6a2b17</loc>`
		);
		expect(xml).toContain("<news:name>Update Night</news:name>");
		expect(xml).toContain("<news:language>en</news:language>");
		expect(xml).toContain("<news:title>TRACE Act &amp; AI models</news:title>");
		expect(xml).toContain("<news:publication_date>");
		expect(xml).not.toContain("6b1cc2428bd92ad86f6a2b35");
		expect(response.headers.get("Content-Type")).toContain("application/xml");
		assertWellFormedXml(xml);
	});

	test("a quiet two days is a real, empty sitemap", async () => {
		for (const items of [
			[],
			[{ id: "6b1cc2428bd92ad86f6a2b35", postedAt: hoursAgo(80), title: "A" }],
		]) {
			answer(() => Response.json({ items }));
			const response = await GET();
			expect(response.status).toBe(200);
			const xml = await response.text();
			expect(xml).not.toContain("<url>");
			assertWellFormedXml(xml);
		}
	});

	test("answers 503 that nobody caches when the API fails", async () => {
		answer(() => new Response("boom", { status: 500 }));
		const failed = await GET();
		expect(failed.status).toBe(503);
		expect(failed.headers.get("Cache-Control")).toBe("no-store");
		expect(failed.headers.get("Retry-After")).toBe("300");
		expect(await failed.text()).not.toContain("<urlset");

		answer(() => {
			throw new TypeError("fetch failed");
		});
		expect((await GET()).status).toBe(503);
	});

	test("answers 503 when the API answer has no items list", async () => {
		answer(() => Response.json({ error: "Unknown sitemap part or page." }));
		expect((await GET()).status).toBe(503);
	});

	test("is built per request, never baked in at build time", () => {
		expect(dynamic).toBe("force-dynamic");
	});
});
