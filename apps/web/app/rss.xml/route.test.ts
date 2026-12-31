import { describe, expect, test } from "bun:test";
import { SITE_URL } from "@/src/lib/site";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { assertWellFormedXml } from "@/src/testing/well-formed-xml";
import { dynamic as aliasDynamic, GET as feedAlias } from "../feed.xml/route";
import {
	dynamic as llmsDynamic,
	GET as llmsFull,
} from "../llms-full.txt/route";
import {
	dynamic as atomDynamic,
	GET as atomFeed,
} from "../news/atom.xml/route";
import {
	dynamic as jsonDynamic,
	GET as jsonFeed,
} from "../news/feed.json/route";
import {
	dynamic as newsDynamic,
	GET as newsFeed,
} from "../news/feed.xml/route";
import {
	dynamic as toolsDynamic,
	GET as toolsFeed,
} from "../tools/feed.xml/route";
import { dynamic as siteDynamic, GET as siteFeed } from "./route";

const { answer, calls } = fakeFetch({ serverUrl: "http://api.test" });

const NEWS = {
	items: [
		{
			_id: "n1",
			postedAt: "2026-03-09T08:00:00.000Z",
			sourceUrl: "https://news.example/a",
			title: "Launch & more",
			image: "https://img.example/a.png",
		},
	],
};

describe("the site RSS feed", () => {
	test("/rss.xml serves the news as RSS with its own self link", async () => {
		answer(() => Response.json(NEWS));
		const response = await siteFeed();
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"application/rss+xml; charset=utf-8"
		);
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=3600, s-maxage=3600"
		);
		expect(calls[0]?.url).toStartWith("http://api.test/api/news?");
		const xml = await response.text();
		assertWellFormedXml(xml);
		expect(xml).toContain(
			`<atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml"/>`
		);
		expect(xml).toContain("<title>Launch &amp; more</title>");
		expect(xml).toContain("<pubDate>Mon, 09 Mar 2026 08:00:00 GMT</pubDate>");
		expect(xml).toContain(
			'<media:content url="https://img.example/a.png" medium="image"/>'
		);
	});

	test("/feed.xml and /news/feed.xml serve the same items under their own path", async () => {
		answer(() => Response.json(NEWS));
		const [site, alias, news] = await Promise.all(
			[siteFeed(), feedAlias(), newsFeed()].map((r) => r.then((x) => x.text()))
		);
		expect(alias).toContain(
			`<atom:link href="${SITE_URL}/feed.xml" rel="self"`
		);
		expect(news).toContain(
			`<atom:link href="${SITE_URL}/news/feed.xml" rel="self"`
		);
		const itemsOf = (xml: string | undefined) =>
			xml?.slice(xml.indexOf("<item>"));
		expect(itemsOf(alias)).toBe(itemsOf(site));
		expect(itemsOf(news)).toBe(itemsOf(site));
	});

	test("no news at all is a valid feed without items", async () => {
		answer(() => Response.json({ items: [] }));
		const response = await siteFeed();
		expect(response.status).toBe(200);
		const xml = await response.text();
		assertWellFormedXml(xml);
		expect(xml).not.toContain("<item>");
	});
});

describe.each([
	["/rss.xml", siteFeed, siteDynamic],
	["/feed.xml", feedAlias, aliasDynamic],
	["/news/feed.xml", newsFeed, newsDynamic],
	["/news/atom.xml", atomFeed, atomDynamic],
	["/news/feed.json", jsonFeed, jsonDynamic],
	["/tools/feed.xml", toolsFeed, toolsDynamic],
	["/llms-full.txt", llmsFull, llmsDynamic],
])("%s", (_path, feed, dynamic) => {
	test("answers 503 that nobody caches when the API fails", async () => {
		for (const failed of [
			() => new Response("down", { status: 503 }),
			() => Response.json({ error: "no list" }),
		]) {
			answer(failed);
			const response = await feed();
			expect(response.status).toBe(503);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(response.headers.get("Retry-After")).toBe("300");
		}
	});

	test("asks the API every time and is never baked in at build time", async () => {
		answer(() => Response.json({ items: [] }));
		expect((await feed()).status).toBe(200);
		expect(calls[0]?.init).toMatchObject({ next: { revalidate: 0 } });
		expect(dynamic).toBe("force-dynamic");
	});
});
