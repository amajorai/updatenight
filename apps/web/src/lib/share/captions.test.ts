import { describe, expect, test } from "bun:test";
import {
	buildCaption,
	buildCaptions,
	CAPTION_LIMITS,
	CAPTION_NETWORKS,
	captionIntentUrl,
	captionLength,
	captionUrl,
	cardFileName,
	type ShareSubject,
} from "./captions";
import { LONG_DASHES } from "./text";

const URL_X = "https://app.updatenight.com/news/abc?utm_source=x";

const story: ShareSubject = {
	byline: "The Verge",
	card: "/og/news/6750aa11bb22cc33dd44ee55",
	kind: "news",
	path: "/news/6750aa11bb22cc33dd44ee55",
	text: "The new model is faster and cheaper, and it ships to every plan today.",
	title: "OpenAI ships a faster model",
};

const post: ShareSubject = {
	byline: "Mara Chen",
	card: "/og/post/6750aa11bb22cc33dd44ee66",
	kind: "post",
	path: "/posts/6750aa11bb22cc33dd44ee66",
	text: "Shipped dark mode for the dashboard today.",
	title: "Mara Chen",
};

describe("buildCaption", () => {
	test("a news story: headline, summary, outlet and link", () => {
		expect(buildCaption("x", story, URL_X)).toBe(
			[
				"OpenAI ships a faster model",
				"The new model is faster and cheaper, and it ships to every plan today.",
				`Via The Verge, on Update Night\n${URL_X}`,
			].join("\n\n")
		);
	});

	test("a post: the words in quotes, then who wrote them", () => {
		expect(buildCaption("threads", post, "https://u.test/p")).toBe(
			'"Shipped dark mode for the dashboard today."\n\nMara Chen on Update Night\nhttps://u.test/p'
		);
	});

	test("a post with no words is just who and the link", () => {
		expect(
			buildCaption("plain", { ...post, text: "" }, "https://u.test/p")
		).toBe("Mara Chen on Update Night\nhttps://u.test/p");
	});

	test("an entry names its maker and says where it was found", () => {
		expect(
			buildCaption(
				"linkedin",
				{
					byline: "Harbor Labs",
					card: "/og/mcp/harbor",
					kind: "mcp",
					path: "/mcp/harbor",
					text: "Query your databases from any agent.",
					title: "Harbor MCP",
				},
				"https://u.test/h"
			)
		).toBe(
			"Harbor MCP by Harbor Labs\n\nQuery your databases from any agent.\n\nFound it on Update Night\nhttps://u.test/h"
		);
	});

	test("every caption fits its network, long text is cut at a word", () => {
		const long = { ...story, text: "word ".repeat(400) };
		for (const network of CAPTION_NETWORKS) {
			const url = captionUrl(long, network);
			const caption = buildCaption(network, long, url);
			const limit = CAPTION_LIMITS[network];
			if (limit !== null) {
				expect(captionLength(network, caption)).toBeLessThanOrEqual(limit);
			}
			expect(caption.endsWith(url)).toBe(true);
			expect(caption).toContain("word...");
		}
	});

	test("a very long headline is cut too, and the link still fits", () => {
		const huge = { ...story, text: "", title: "Headline ".repeat(60) };
		const url = captionUrl(huge, "bluesky");
		const caption = buildCaption("bluesky", huge, url);
		expect(captionLength("bluesky", caption)).toBeLessThanOrEqual(300);
		expect(caption.endsWith(url)).toBe(true);
	});

	test("leaves the body out when only a scrap of it would fit", () => {
		const tight = {
			...story,
			text: "A summary that is long enough to matter. ".repeat(3),
			title: "T".repeat(150),
		};
		const caption = buildCaption(
			"bluesky",
			tight,
			`https://u.test/${"a".repeat(80)}`
		);
		expect(caption).not.toContain("A summary");
	});

	test("no long dashes and no line breaks from the data", () => {
		const caption = buildCaption(
			"plain",
			{
				...story,
				text: `Fast${LONG_DASHES[1]}and\ncheap`,
				title: `Big${LONG_DASHES[0]}news`,
			},
			"https://u.test/n"
		);
		expect(caption).toBe(
			"Big, news\n\nFast, and cheap\n\nVia The Verge, on Update Night\nhttps://u.test/n"
		);
	});
});

describe("a caption in Chinese", () => {
	const url = "https://u.test/n";
	const words = "今天发布了一个新的工具，";

	test("fits X with a long text", () => {
		const caption = buildCaption(
			"x",
			{ ...story, text: words.repeat(40) },
			url
		);
		expect(captionLength("x", caption)).toBeLessThanOrEqual(280);
		expect(caption).toContain(words);
	});

	test("fits X with a long title", () => {
		const caption = buildCaption(
			"x",
			{ ...story, text: undefined, title: words.repeat(40) },
			url
		);
		expect(captionLength("x", caption)).toBeLessThanOrEqual(280);
		expect(caption).toContain(url);
	});
});

describe("captionLength", () => {
	test("X counts a link as 23 characters", () => {
		expect(captionLength("x", `hi ${"https://a.test/".padEnd(90, "x")}`)).toBe(
			26
		);
		expect(captionLength("bluesky", "hi https://a.test/")).toBe(18);
	});

	test("an emoji counts once, and twice on X", () => {
		expect(captionLength("threads", "ship 🚀")).toBe(6);
		expect(captionLength("x", "ship 🚀")).toBe(7);
		expect(captionLength("x", "👩‍💻")).toBe(2);
	});

	test("X counts a Chinese or Japanese letter as two", () => {
		expect(captionLength("x", "新しい AI")).toBe(9);
		expect(captionLength("bluesky", "新しい AI")).toBe(6);
	});
});

describe("buildCaptions", () => {
	test("one caption per network, each with its own utm_source and the ref", () => {
		const captions = buildCaptions(story, "mara");
		expect(Object.keys(captions)).toEqual([...CAPTION_NETWORKS]);
		expect(captions.x).toContain("utm_source=x");
		expect(captions.linkedin).toContain("utm_source=linkedin");
		expect(captions.plain).toContain("utm_source=copy");
		expect(captions.bluesky).toContain("utm_campaign=news");
		expect(captions.threads).toContain("ref=mara");
	});
});

describe("captionIntentUrl", () => {
	test("X, Threads and Bluesky get the caption, LinkedIn the link", () => {
		expect(captionIntentUrl("x", "a b", "https://u.test")).toBe(
			"https://x.com/intent/tweet?text=a%20b"
		);
		expect(captionIntentUrl("threads", "a&b", "https://u.test")).toBe(
			"https://www.threads.com/intent/post?text=a%26b"
		);
		expect(captionIntentUrl("bluesky", "a", "https://u.test")).toBe(
			"https://bsky.app/intent/compose?text=a"
		);
		expect(captionIntentUrl("linkedin", "a", "https://u.test/?x=1")).toBe(
			"https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fu.test%2F%3Fx%3D1"
		);
		expect(captionIntentUrl("plain", "a", "https://u.test")).toBeNull();
	});
});

describe("cardFileName", () => {
	test("a short, safe file name from the kind and title", () => {
		expect(cardFileName(story)).toBe(
			"updatenight-news-openai-ships-a-faster-model.jpg"
		);
		expect(cardFileName({ kind: "post", title: "!!!" })).toBe(
			"updatenight-post.jpg"
		);
	});
});
