import { describe, expect, test } from "bun:test";
import {
	absoluteUrl,
	buildDirectShareUrl,
	buildShareLinks,
	buildShareUrl,
	isValidShareRef,
	SHARE_NETWORKS,
	shareIntentUrl,
} from "./links";
import { getShareRef } from "./ref";

const BASE = "https://hub.example";

describe("buildShareUrl", () => {
	test("adds source, medium share and the page kind as campaign", () => {
		const url = new URL(
			buildShareUrl("/tools/fernwright", {
				source: "x",
				campaign: "tool",
				base: BASE,
			})
		);
		expect(url.origin + url.pathname).toBe(
			"https://hub.example/tools/fernwright"
		);
		expect(url.searchParams.get("utm_source")).toBe("x");
		expect(url.searchParams.get("utm_medium")).toBe("share");
		expect(url.searchParams.get("utm_campaign")).toBe("tool");
		expect(url.searchParams.has("ref")).toBe(false);
	});

	test("adds a valid ref and drops one with characters outside the code set", () => {
		const withRef = new URL(
			buildShareUrl("/mcp/harbor", {
				source: "copy",
				campaign: "mcp",
				ref: "ma_42-x",
				base: BASE,
			})
		);
		expect(withRef.searchParams.get("ref")).toBe("ma_42-x");
		const bad = new URL(
			buildShareUrl("/mcp/harbor", {
				source: "copy",
				campaign: "mcp",
				ref: "a b&c=<d>",
				base: BASE,
			})
		);
		expect(bad.searchParams.has("ref")).toBe(false);
	});

	test("replaces tracking parameters and a ref already on the page, keeps the rest", () => {
		const url = new URL(
			buildShareUrl(
				"/tools?category=Data%20%26%20files&utm_source=old&utm_term=q&ref=someone",
				{ source: "reddit", campaign: "list", base: BASE }
			)
		);
		expect(url.searchParams.get("category")).toBe("Data & files");
		expect(url.searchParams.get("utm_source")).toBe("reddit");
		expect(url.searchParams.has("utm_term")).toBe(false);
		expect(url.searchParams.has("ref")).toBe(false);
		expect(url.searchParams.getAll("utm_source")).toHaveLength(1);
	});

	test("takes a custom medium for badges", () => {
		const url = new URL(
			buildShareUrl("/tools/fernwright", {
				source: "badge",
				medium: "badge",
				campaign: "tool",
				ref: "badge-fernwright",
				base: BASE,
			})
		);
		expect(url.searchParams.get("utm_medium")).toBe("badge");
		expect(url.searchParams.get("ref")).toBe("badge-fernwright");
	});

	test("encodes a slug with spaces and unicode in the path", () => {
		const url = buildShareUrl("/skills/caf%C3%A9%20kit", {
			source: "copy",
			campaign: "skill",
			base: BASE,
		});
		expect(url.startsWith("https://hub.example/skills/caf%C3%A9%20kit?")).toBe(
			true
		);
	});
});

describe("absoluteUrl", () => {
	test("resolves a path against a base with or without a trailing slash", () => {
		expect(absoluteUrl("/news", "https://hub.example/")).toBe(
			"https://hub.example/news"
		);
		expect(absoluteUrl("/news", "https://hub.example")).toBe(
			"https://hub.example/news"
		);
	});
});

describe("shareIntentUrl", () => {
	const page = "https://hub.example/tools/a?utm_source=x&utm_medium=share";
	const text = "I just found A & B on Update Night: 100% #fast?";
	const title = "A & B";

	test("a title cut in the middle of an emoji still makes a link", () => {
		const title = `${"a".repeat(79)}🚀 is out`;
		const link = shareIntentUrl("hackernews", {
			text: "",
			title,
			url: "https://u.test/n",
		});
		expect(link.endsWith(`&t=${"a".repeat(79)}`)).toBe(true);
	});

	test("percent encodes text and url, so no raw & ? # or space reaches the intent", () => {
		const href = shareIntentUrl("x", { url: page, text, title });
		const parsed = new URL(href);
		expect(parsed.origin).toBe("https://x.com");
		expect(parsed.searchParams.get("text")).toBe(text);
		expect(parsed.searchParams.get("url")).toBe(page);
		expect(href).not.toContain(" ");
		expect(href.split("#")).toHaveLength(1);
	});

	test("each network gets the fields it reads", () => {
		const get = (network: Parameters<typeof shareIntentUrl>[0]) =>
			new URL(shareIntentUrl(network, { url: page, text, title }));
		expect(get("linkedin").searchParams.get("url")).toBe(page);
		expect(get("reddit").searchParams.get("title")).toBe(title);
		expect(get("reddit").searchParams.get("url")).toBe(page);
		expect(get("hackernews").searchParams.get("u")).toBe(page);
		expect(get("hackernews").searchParams.get("t")).toBe(title);
		expect(get("facebook").searchParams.get("u")).toBe(page);
		expect(get("bluesky").searchParams.get("text")).toBe(`${text} ${page}`);
		expect(get("threads").searchParams.get("url")).toBe(page);
		expect(get("whatsapp").searchParams.get("text")).toBe(`${text} ${page}`);
		expect(get("telegram").searchParams.get("url")).toBe(page);
		expect(get("telegram").searchParams.get("text")).toBe(text);
	});

	test("email is a mailto with subject and body, spaces as %20 not +", () => {
		const href = shareIntentUrl("email", { url: page, text, title });
		expect(href.startsWith("mailto:?subject=A%20%26%20B&body=")).toBe(true);
		expect(href).not.toContain("+");
		const body = decodeURIComponent(href.split("&body=")[1] ?? "");
		expect(body).toBe(`${text}\n\n${page}`);
	});

	test("Hacker News titles are cut to its 80 character limit", () => {
		const long = "x".repeat(120);
		const href = shareIntentUrl("hackernews", { url: page, text, title: long });
		expect(new URL(href).searchParams.get("t")).toHaveLength(80);
	});
});

describe("buildShareLinks", () => {
	test("one link per network in menu order, each tagged with its own source", () => {
		const links = buildShareLinks(
			{
				path: "/tools/fernwright",
				campaign: "tool",
				text: "I just found Fernwright on Update Night.",
				title: "Fernwright",
				ref: "abc",
			},
			BASE
		);
		expect(links.map((l) => l.network)).toEqual([...SHARE_NETWORKS]);
		const x = new URL(links[0]?.href ?? "");
		const shared = new URL(x.searchParams.get("url") ?? "");
		expect(shared.searchParams.get("utm_source")).toBe("x");
		expect(shared.searchParams.get("utm_campaign")).toBe("tool");
		expect(shared.searchParams.get("ref")).toBe("abc");
		const reddit = new URL(links[2]?.href ?? "");
		expect(
			new URL(reddit.searchParams.get("url") ?? "").searchParams.get(
				"utm_source"
			)
		).toBe("reddit");
	});

	test("copy and native links carry their own source", () => {
		const target = { path: "/news", campaign: "list" as const };
		expect(
			new URL(buildDirectShareUrl(target, "copy", BASE)).searchParams.get(
				"utm_source"
			)
		).toBe("copy");
		expect(
			new URL(buildDirectShareUrl(target, "native", BASE)).searchParams.get(
				"utm_source"
			)
		).toBe("native");
	});
});

describe("refs", () => {
	test("getShareRef has no code until referrals fill it in", () => {
		expect(getShareRef()).toBeNull();
	});

	test("isValidShareRef accepts codes and badge markers only", () => {
		expect(isValidShareRef("badge-fernwright")).toBe(true);
		expect(isValidShareRef("")).toBe(false);
		expect(isValidShareRef("a".repeat(65))).toBe(false);
		expect(isValidShareRef("x/../y")).toBe(false);
		expect(isValidShareRef(null)).toBe(false);
	});
});
