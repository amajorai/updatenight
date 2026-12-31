import { describe, expect, test } from "bun:test";
import {
	buildListMetadata,
	buildMetadata,
	canonicalPath,
	clampDescription,
	DESCRIPTION_MAX,
	isListVariant,
	listPageNumber,
	NOINDEX_FOLLOW,
	SITE_FEED_ALTERNATE,
} from "./metadata";

describe("canonicalPath", () => {
	test("drops query, fragment and trailing slashes", () => {
		expect(canonicalPath("/tools/?category=AI#top")).toBe("/tools");
		expect(canonicalPath("/tools//")).toBe("/tools");
		expect(canonicalPath("tools/a")).toBe("/tools/a");
	});

	test("keeps the root as a single slash", () => {
		expect(canonicalPath("/")).toBe("/");
		expect(canonicalPath("")).toBe("/");
		expect(canonicalPath("/?ref=x")).toBe("/");
	});
});

describe("clampDescription", () => {
	test("collapses whitespace and keeps short text", () => {
		expect(clampDescription("  A   tool\n for agents ")).toBe(
			"A tool for agents"
		);
	});

	test("returns undefined for empty text", () => {
		expect(clampDescription("   ")).toBeUndefined();
		expect(clampDescription(null)).toBeUndefined();
	});

	test("cuts long text at a word boundary within the limit", () => {
		const text = "word ".repeat(80);
		const out = clampDescription(text) ?? "";
		expect(out.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
		expect(out.endsWith("word...")).toBe(true);
	});

	test("never cuts an emoji in half", () => {
		for (let before = 150; before <= 160; before++) {
			const out =
				clampDescription(`${"a".repeat(before)}\u{1f680}${"b".repeat(40)}`) ??
				"";
			expect(out.isWellFormed()).toBe(true);
			expect(out.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
		}
	});
});

describe("buildMetadata", () => {
	test("sets canonical, Open Graph, Twitter card and robots from one input", () => {
		const meta = buildMetadata({
			title: "Cursor",
			description: "The AI code editor",
			path: "/tools/cursor/",
			image: "/og/tool/cursor",
		});
		expect(meta.title).toBe("Cursor");
		expect(meta.description).toBe("The AI code editor");
		expect(meta.alternates?.canonical).toBe("/tools/cursor");
		expect(meta.openGraph).toMatchObject({
			type: "website",
			url: "/tools/cursor",
			siteName: "Update Night",
			title: "Cursor",
			images: [
				{ url: "/og/tool/cursor", width: 1200, height: 630, alt: "Cursor" },
			],
		});
		expect(meta.twitter).toMatchObject({
			card: "summary_large_image",
			images: ["/og/tool/cursor"],
		});
		expect(meta.robots).toEqual({ index: true, follow: true });
	});

	test("falls back to the default card and marks noindex pages", () => {
		const meta = buildMetadata({ title: "Claim", path: "/x", noindex: true });
		expect(meta.openGraph?.images).toEqual([
			{ url: "/og", width: 1200, height: 630, alt: "Claim" },
		]);
		expect(meta.robots).toEqual(NOINDEX_FOLLOW);
	});

	test("an absolute title skips the site title template", () => {
		const meta = buildMetadata({
			title: "Update Night",
			path: "/",
			absoluteTitle: true,
		});
		expect(meta.title).toEqual({ absolute: "Update Night" });
	});

	test("links feeds as alternates", () => {
		const meta = buildMetadata({
			title: "News",
			path: "/news",
			feeds: {
				rss: "/news/feed.xml",
				atom: "/news/atom.xml",
				json: "/news/feed.json",
			},
		});
		expect(meta.alternates?.types).toEqual({
			"application/rss+xml": [
				{ url: "/news/feed.xml", title: "News" },
				{ url: "/rss.xml", title: "Update Night news" },
			],
			"application/atom+xml": "/news/atom.xml",
			"application/feed+json": "/news/feed.json",
		});
	});

	test("every page links the site feed, since its alternates replace the root ones", () => {
		const meta = buildMetadata({ title: "Cursor", path: "/tools/cursor" });
		expect(meta.alternates?.types).toEqual(SITE_FEED_ALTERNATE);
		expect(SITE_FEED_ALTERNATE).toEqual({
			"application/rss+xml": [{ url: "/rss.xml", title: "Update Night news" }],
		});
	});

	test("article pages carry their dates", () => {
		const meta = buildMetadata({
			title: "Story",
			path: "/news/1",
			type: "article",
			publishedTime: "2026-11-01T00:00:00.000Z",
		});
		expect(meta.openGraph).toMatchObject({
			type: "article",
			publishedTime: "2026-11-01T00:00:00.000Z",
		});
	});
});

describe("list pages", () => {
	test("plain list is indexed with its own canonical", () => {
		const meta = buildListMetadata({ title: "Tools", path: "/tools" }, {});
		expect(meta.alternates?.canonical).toBe("/tools");
		expect(meta.robots).toEqual({ index: true, follow: true });
	});

	test("filtered variants are noindex and point at the plain list", () => {
		const meta = buildListMetadata(
			{ title: "Tools", path: "/tools" },
			{ category: "AI" }
		);
		expect(meta.alternates?.canonical).toBe("/tools");
		expect(meta.robots).toEqual(NOINDEX_FOLLOW);
	});

	test("page 2 is canonical to itself", () => {
		const meta = buildListMetadata(
			{ title: "Tools", path: "/tools" },
			{ page: "2" }
		);
		expect(meta.alternates?.canonical).toBe("/tools?page=2");
		expect(meta.title).toBe("Tools (page 2)");
		expect(meta.robots).toEqual({ index: true, follow: true });
	});

	test("an empty list is noindex", () => {
		const meta = buildListMetadata(
			{ title: "Tools", path: "/tools", empty: true },
			{}
		);
		expect(meta.robots).toEqual(NOINDEX_FOLLOW);
	});

	test("variant and page detection", () => {
		expect(isListVariant({ category: "" })).toBe(false);
		expect(isListVariant({ page: "3" })).toBe(false);
		expect(isListVariant({ sort: "new" })).toBe(true);
		expect(isListVariant({ ref: "x", utm_source: "newsletter" })).toBe(false);
		expect(isListVariant({ category: "ai", utm_source: "x" })).toBe(true);
		expect(isListVariant({ q: ["a"] })).toBe(true);
		expect(listPageNumber({ page: "0" })).toBe(1);
		expect(listPageNumber({ page: "x" })).toBe(1);
		expect(listPageNumber({ page: ["4"] })).toBe(4);
		expect(listPageNumber(undefined)).toBe(1);
	});
});
