import { describe, expect, test } from "bun:test";
import {
	buildAtom,
	buildJsonFeed,
	buildRss,
	FEED_ITEM_LIMIT,
	type FeedChannel,
	feedItems,
	newsFeedItems,
	toolFeedItems,
} from "./feeds";

const SITE = "https://example.test";
const NOW = new Date("2026-03-10T12:00:00.000Z");

const NEWS = [
	{
		_id: "n1",
		postedAt: "2026-03-09T08:00:00.000Z",
		sourceName: "Wire & Co",
		sourceUrl: "https://news.example/a?x=1",
		summary: 'Models <b>"fast"</b> & cheap',
		title: "Launch <today> & 'more'",
		topics: ["ai", "llm"],
	},
	{
		_id: "n2",
		postedAt: "2026-03-10T08:00:00.000Z",
		sourceUrl: "https://news.example/b",
		title: "Newer story",
		category: "release",
	},
	{
		_id: "bad-date",
		postedAt: "yesterday",
		sourceUrl: "https://news.example/c",
		title: "No real date",
	},
];

function newsChannel(): FeedChannel {
	return {
		title: "Update Night news",
		description: "News & updates",
		homeUrl: `${SITE}/news`,
		feedUrl: `${SITE}/news/feed.xml`,
		items: newsFeedItems(SITE, NEWS),
	};
}

describe("feed items", () => {
	test("news items open their source with our ref and keep a stable id", () => {
		const [first] = newsFeedItems(SITE, NEWS);
		expect(first).toEqual({
			id: `${SITE}/news#n1`,
			title: "Launch <today> & 'more'",
			url: "https://news.example/a?x=1&ref=updatenight",
			summary: 'Models <b>"fast"</b> & cheap',
			published: "2026-03-09T08:00:00.000Z",
			authorName: "Wire & Co",
			categories: ["ai", "llm"],
			image: undefined,
		});
		expect(newsFeedItems(SITE, NEWS)[1]?.categories).toEqual(["release"]);
	});

	test("tool items open the tool page on the site", () => {
		const [tool] = toolFeedItems(SITE, [
			{
				name: "Vector Atlas",
				slug: "vector atlas",
				tagline: "Maps for vectors",
				description: "Longer text",
				publishedAt: "2026-03-01T00:00:00.000Z",
				categories: ["Databases"],
			},
		]);
		expect(tool?.url).toBe(`${SITE}/tools/vector%20atlas`);
		expect(tool?.id).toBe(tool?.url);
		expect(tool?.summary).toBe("Maps for vectors");
	});

	test("drops items without a real date, title or absolute URL, newest first", () => {
		const items = feedItems([
			...newsFeedItems(SITE, NEWS),
			{ id: "x", title: " ", url: "https://a.test", published: NOW.toJSON() },
			{ id: "y", title: "Relative", url: "/tools/y", published: NOW.toJSON() },
		]);
		expect(items.map((item) => item.id)).toEqual([
			`${SITE}/news#n2`,
			`${SITE}/news#n1`,
		]);
	});

	test("caps a feed at the item limit", () => {
		const many = Array.from({ length: FEED_ITEM_LIMIT + 3 }, (_, i) => ({
			id: String(i),
			title: `Item ${i}`,
			url: `https://a.test/${i}`,
			published: new Date(NOW.getTime() - i * 1000).toISOString(),
		}));
		expect(feedItems(many)).toHaveLength(FEED_ITEM_LIMIT);
	});
});

describe("RSS 2.0", () => {
	const xml = buildRss(newsChannel(), NOW);

	test("escapes every text field and the self link", () => {
		expect(xml).toContain(
			"<title>Launch &lt;today&gt; &amp; &apos;more&apos;</title>"
		);
		expect(xml).toContain(
			"<description>Models &lt;b&gt;&quot;fast&quot;&lt;/b&gt; &amp; cheap</description>"
		);
		expect(xml).toContain(
			"<link>https://news.example/a?x=1&amp;ref=updatenight</link>"
		);
		expect(xml).toContain("<dc:creator>Wire &amp; Co</dc:creator>");
		expect(xml).toContain("<description>News &amp; updates</description>");
		expect(xml).toContain(
			`<atom:link href="${SITE}/news/feed.xml" rel="self" type="application/rss+xml"/>`
		);
		expect(xml).not.toContain("<today>");
	});

	test("dates in RFC 822, channel date from the newest item", () => {
		expect(xml).toContain("<pubDate>Mon, 09 Mar 2026 08:00:00 GMT</pubDate>");
		expect(xml).toContain(
			"<lastBuildDate>Tue, 10 Mar 2026 08:00:00 GMT</lastBuildDate>"
		);
		expect(xml).toContain(`<guid isPermaLink="false">${SITE}/news#n1</guid>`);
		expect(xml).toContain("<category>ai</category>");
		expect(xml.match(/<item>/g)).toHaveLength(2);
	});

	test("an empty feed is still a valid channel dated now", () => {
		const empty = buildRss({ ...newsChannel(), items: [] }, NOW);
		expect(empty).toContain("<lastBuildDate>Tue, 10 Mar 2026 12:00:00 GMT");
		expect(empty).not.toContain("<item>");
		expect(empty.trim().endsWith("</rss>")).toBe(true);
	});
});

describe("Atom", () => {
	const xml = buildAtom(
		{ ...newsChannel(), feedUrl: `${SITE}/news/atom.xml` },
		NOW
	);

	test("has id, updated, self link and escaped entries", () => {
		expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom"');
		expect(xml).toContain(`<id>${SITE}/news</id>`);
		expect(xml).toContain("<updated>2026-03-10T08:00:00.000Z</updated>");
		expect(xml).toContain(
			`<link href="${SITE}/news/atom.xml" rel="self" type="application/atom+xml"/>`
		);
		expect(xml).toContain(
			'<link href="https://news.example/a?x=1&amp;ref=updatenight"/>'
		);
		expect(xml).toContain(
			"<title>Launch &lt;today&gt; &amp; &apos;more&apos;</title>"
		);
		expect(xml).toContain("<published>2026-03-09T08:00:00.000Z</published>");
		expect(xml).toContain('<category term="llm"/>');
		expect(xml.match(/<entry>/g)).toHaveLength(2);
	});
});

describe("JSON Feed", () => {
	test("follows version 1.1 with the item fields", () => {
		const feed = JSON.parse(
			buildJsonFeed({ ...newsChannel(), feedUrl: `${SITE}/news/feed.json` })
		);
		expect(feed.version).toBe("https://jsonfeed.org/version/1.1");
		expect(feed.feed_url).toBe(`${SITE}/news/feed.json`);
		expect(feed.home_page_url).toBe(`${SITE}/news`);
		expect(feed.items).toHaveLength(2);
		expect(feed.items[1]).toEqual({
			id: `${SITE}/news#n1`,
			url: "https://news.example/a?x=1&ref=updatenight",
			title: "Launch <today> & 'more'",
			summary: 'Models <b>"fast"</b> & cheap',
			content_text: 'Models <b>"fast"</b> & cheap',
			date_published: "2026-03-09T08:00:00.000Z",
			authors: [{ name: "Wire & Co" }],
			tags: ["ai", "llm"],
		});
		expect(feed.items[0].authors).toBeUndefined();
		expect(feed.items[0].content_text).toBe("Newer story");
	});
});
