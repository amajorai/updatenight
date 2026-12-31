import { describe, expect, test } from "bun:test";
import { parseFeed } from "./feed-parse.ts";
import {
	DEFAULT_NEWS_FEEDS,
	dropRepeats,
	type FeedStory,
	feedFromUrl,
	freshItems,
	sameStory,
	storyToSource,
	titleWords,
} from "./feeds.ts";

const NOW = new Date("2026-12-02T12:00:00Z");

const RSS = `<?xml version="1.0"?><rss><channel><title>Site</title>
<item><title><![CDATA[OpenAI ships GPT &amp; tools]]></title>
<link>https://example.com/a?utm_source=rss</link>
<pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate>
<description><![CDATA[<p>The <b>new</b> release.</p>]]></description></item>
<item><title>Plain http link</title><link>http://example.com/b</link>
<pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate></item>
<item><title>Guid only</title><guid isPermaLink="true">https://example.com/c</guid></item>
<item><title>Guid not a link</title><guid isPermaLink="false">https://example.com/d</guid></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom">
<entry><title type="html">Atom story</title>
<link rel="replies" href="https://example.com/comments"/>
<link rel="alternate" href="https://example.com/atom-story"/>
<updated>2026-12-01T10:00:00Z</updated><summary>Short text</summary></entry>
</feed>`;

describe("parseFeed", () => {
	test("reads RSS items, opens CDATA, drops markup and non-https links", () => {
		const items = parseFeed(RSS);
		expect(items.map((item) => item.title)).toEqual([
			"OpenAI ships GPT & tools",
			"Guid only",
		]);
		expect(items[0]?.url).toBe("https://example.com/a?utm_source=rss");
		expect(items[0]?.summary).toBe("The new release.");
		expect(items[0]?.publishedAt?.toISOString()).toBe(
			"2026-12-02T08:00:00.000Z"
		);
		expect(items[1]?.url).toBe("https://example.com/c");
	});

	test("reads Atom entries and prefers the alternate link", () => {
		const [item] = parseFeed(ATOM);
		expect(item?.url).toBe("https://example.com/atom-story");
		expect(item?.summary).toBe("Short text");
	});

	test("a broken feed gives no items", () => {
		expect(parseFeed("<html>not a feed")).toEqual([]);
	});
});

describe("feeds", () => {
	test("every built-in feed is https with a unique slug", () => {
		const slugs = new Set(DEFAULT_NEWS_FEEDS.map((feed) => feed.slug));
		expect(slugs.size).toBe(DEFAULT_NEWS_FEEDS.length);
		for (const feed of DEFAULT_NEWS_FEEDS) {
			expect(feed.url.startsWith("https://")).toBe(true);
		}
	});

	test("feedFromUrl takes https feeds only, without credentials", () => {
		expect(feedFromUrl("https://www.Example.com/feed")).toEqual({
			name: "example.com",
			slug: "example-com",
			url: "https://www.example.com/feed",
		});
		expect(feedFromUrl("http://example.com/feed")).toBeNull();
		expect(feedFromUrl("https://user:pw@example.com/feed")).toBeNull();
		expect(feedFromUrl("not a url")).toBeNull();
	});

	test("freshItems keeps dated stories of the last three days, newest first", () => {
		const items = [
			{
				title: "old",
				url: "https://a/1",
				publishedAt: new Date("2026-11-20T00:00:00Z"),
			},
			{
				title: "new",
				url: "https://a/2",
				publishedAt: new Date("2026-12-02T10:00:00Z"),
			},
			{
				title: "newer",
				url: "https://a/3",
				publishedAt: new Date("2026-12-02T11:00:00Z"),
			},
			{ title: "undated", url: "https://a/4" },
			{
				title: "future",
				url: "https://a/5",
				publishedAt: new Date("2026-12-09T00:00:00Z"),
			},
			{
				title: "story",
				url: "https://a/customer-stories/x",
				publishedAt: new Date("2026-12-02T10:00:00Z"),
			},
		];
		expect(freshItems(items, NOW).map((item) => item.title)).toEqual([
			"newer",
			"new",
		]);
	});

	test("the same story from two outlets is kept once, first outlet wins", () => {
		const feed = DEFAULT_NEWS_FEEDS[0] as (typeof DEFAULT_NEWS_FEEDS)[number];
		const story = (
			title: string,
			hour: number,
			host = "example.com"
		): FeedStory => ({
			feed,
			item: {
				title,
				url: `https://${host}/${hour}`,
				publishedAt: new Date(`2026-12-02T0${hour}:00:00Z`),
			},
		});
		const { dropped, kept, repeats } = dropRepeats(
			[
				story(
					"Anthropic launches Claude agent marketplace for developers",
					5,
					"other.example"
				),
				story("Anthropic launches Claude agent marketplace", 3),
				story("Google ships Gemini update", 4),
				story("Vercel raises funding round", 6),
			],
			[
				{
					title: "Vercel raises new funding round",
					url: "https://third.example/a",
				},
			]
		);
		expect(kept.map((item) => item.item.url)).toEqual([
			"https://example.com/3",
			"https://example.com/4",
		]);
		expect(repeats).toBe(2);
		expect(dropped.map((item) => item.item.url)).toEqual([
			"https://other.example/5",
			"https://example.com/6",
		]);
	});

	test("one outlet's similar titles are two announcements", () => {
		const feed = DEFAULT_NEWS_FEEDS[0] as (typeof DEFAULT_NEWS_FEEDS)[number];
		const story = (title: string, url: string): FeedStory => ({
			feed,
			item: { title, url, publishedAt: new Date("2026-12-02T05:00:00Z") },
		});
		const page = "https://vercel.com/changelog/kimi-k3-2-flash";
		const onGateway = "Kimi K3.2 Flash now available on AI Gateway";
		const onZdr = "Kimi K3.2 Flash now available on Audited ZDR in AI Gateway";
		const { dropped, kept } = dropRepeats(
			[
				story(onZdr, `${page}-on-audited-zdr`),
				// The page of an earlier run is still a repeat.
				story(onGateway, `${page}-on-ai-gateway`),
				// Another outlet on the same story too.
				story(onGateway, "https://other.example/kimi"),
			],
			[{ title: onGateway, url: `${page}-on-ai-gateway` }]
		);
		expect(kept.map((item) => item.item.title)).toEqual([onZdr]);
		expect(dropped).toHaveLength(2);
	});

	test("short titles with few shared words are different stories", () => {
		expect(sameStory(titleWords("AI news"), titleWords("AI news today"))).toBe(
			false
		);
	});

	test("another product or another version is another story", () => {
		const same = (a: string, b: string) =>
			sameStory(titleWords(a), titleWords(b));
		expect(
			same(
				"Seedance 2.6 Flash now available on AI Gateway",
				"Kimi K3.2 Flash now available on AI Gateway"
			)
		).toBe(false);
		expect(
			same(
				"Claude Opus 4.5 is now available in GitHub Copilot",
				"Claude Opus 4.6 is now available in GitHub Copilot"
			)
		).toBe(false);
		expect(
			same(
				"Claude Opus 4.5 is now available in GitHub Copilot",
				"GitHub Copilot gets Claude Opus 4.5"
			)
		).toBe(true);
		// One outlet leaves the version out: still the same story.
		expect(
			same(
				"Claude Opus 4.5 is now available in GitHub Copilot",
				"GitHub Copilot gets Claude Opus"
			)
		).toBe(true);
	});

	test("storyToSource makes one feed message about the story link", () => {
		const feed = DEFAULT_NEWS_FEEDS[0] as (typeof DEFAULT_NEWS_FEEDS)[number];
		const message = storyToSource(
			{
				feed,
				item: { title: "Title", summary: "Body", url: "https://example.com/x" },
			},
			NOW
		);
		expect(message).toMatchObject({
			kind: "feed",
			channelName: `feed-${feed.slug}`,
			onlyUrl: "https://example.com/x",
			text: "Title\nBody",
			date: NOW,
		});
		expect(message.embeds[0]?.siteName).toBe(feed.name);
	});
});
