import { describe, expect, test } from "bun:test";
import { SITE_URL } from "@/src/lib/site";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { assertWellFormedXml } from "@/src/testing/well-formed-xml";
import { GET as feedAlias } from "../feed.xml/route";
import { GET as newsFeed } from "../news/feed.xml/route";
import { GET as siteFeed } from "./route";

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

	test("an API that is down gives an empty but valid feed", async () => {
		answer(() => new Response("down", { status: 503 }));
		const response = await siteFeed();
		expect(response.status).toBe(200);
		const xml = await response.text();
		assertWellFormedXml(xml);
		expect(xml).not.toContain("<item>");
	});
});
