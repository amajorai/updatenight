import { describe, expect, test } from "bun:test";
import {
	PRICING_DESCRIPTION,
	PRO_FROM_PER_DAY,
} from "@updatenight/config/pricing-tiers";
import { DESCRIPTION_MAX, NOINDEX_FOLLOW } from "./metadata";
import {
	directoryPageMetadata,
	homeMetadata,
	newsListMetadata,
	pricingMetadata,
	publisherMetadata,
	publishersListMetadata,
	toolsListMetadata,
	utilityPageMetadata,
} from "./pages";

describe("page metadata", () => {
	test("home is indexed with the root canonical", async () => {
		const data = await homeMetadata({ searchParams: Promise.resolve({}) });
		expect(data.alternates?.canonical).toBe("/");
		expect(data.robots).toEqual({ index: true, follow: true });
	});

	test("a page number makes no copy of a page that has no pages", async () => {
		for (const [metadata, path] of [
			[homeMetadata, "/"],
			[publishersListMetadata, "/publishers"],
		] as const) {
			const plain = await metadata({ searchParams: Promise.resolve({}) });
			const numbered = await metadata({
				searchParams: Promise.resolve({ page: "9999" }),
			});
			expect(numbered).toEqual(plain);
			expect(numbered.alternates?.canonical).toBe(path);
		}
		const outlets = await publishersListMetadata({
			searchParams: Promise.resolve({ kind: "outlets", page: "2" }),
		});
		expect(outlets.robots).toEqual(NOINDEX_FOLLOW);
	});

	test("a filtered tools list is noindex and canonical to /tools", async () => {
		const data = await toolsListMetadata({
			searchParams: Promise.resolve({ category: "AI" }),
		});
		expect(data.alternates?.canonical).toBe("/tools");
		expect(data.robots).toEqual(NOINDEX_FOLLOW);
		expect(data.alternates?.types).toEqual({
			"application/rss+xml": [
				{ url: "/tools/feed.xml", title: "AI tools for developers" },
				{ url: "/rss.xml", title: "Update Night news" },
			],
		});
	});

	test("a directory type is its own canonical, on later pages too", async () => {
		const one = await directoryPageMetadata({
			searchParams: Promise.resolve({ type: "mcp", utm_source: "x" }),
		});
		expect(one.alternates?.canonical).toBe("/directory?type=mcp");
		expect(one.robots).toEqual({ index: true, follow: true });
		const two = await directoryPageMetadata(
			{ searchParams: Promise.resolve({ page: "2", type: "mcp" }) },
			() => Promise.resolve(48)
		);
		expect(two.alternates?.canonical).toBe("/directory?type=mcp&page=2");
		expect(two.title).toBe("MCP servers (page 2)");
		expect(two.robots).toEqual({ index: true, follow: true });
	});

	test("a page number that is none shows the first page", async () => {
		for (const page of ["1.5", "-2", "x"]) {
			const data = await directoryPageMetadata({
				searchParams: Promise.resolve({ page }),
			});
			expect(data.alternates?.canonical).toBe("/directory");
			expect(data.title).toBe("Tools, skills, MCP servers and components");
		}
	});

	test("a page past the last one is not indexed", async () => {
		for (const metadata of [directoryPageMetadata, newsListMetadata]) {
			const past = await metadata(
				{ searchParams: Promise.resolve({ page: "900" }) },
				() => Promise.resolve(0)
			);
			expect(past.robots).toEqual(NOINDEX_FOLLOW);
			const endless = await metadata({
				searchParams: Promise.resolve({ page: "99999999" }),
			});
			expect(endless.robots).toEqual(NOINDEX_FOLLOW);
			const failed = await metadata(
				{ searchParams: Promise.resolve({ page: "2" }) },
				() => Promise.reject(new Error("down"))
			);
			expect(failed.robots).toEqual({ index: true, follow: true });
		}
	});

	test("static pages carry their own canonical and og url", () => {
		expect(pricingMetadata.alternates?.canonical).toBe("/pricing");
		expect(pricingMetadata.openGraph?.url).toBe("/pricing");
	});

	test("the pricing description quotes the price from config", () => {
		expect(PRICING_DESCRIPTION.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
		expect(pricingMetadata.description).toBe(PRICING_DESCRIPTION);
		expect(pricingMetadata.description).toContain(`US${PRO_FROM_PER_DAY}`);
	});

	test("a publisher without entries is noindex, with entries indexed", () => {
		const publisher = { name: "Acme", slug: "acme" };
		expect(publisherMetadata(publisher, { entries: 0 }).robots).toEqual(
			NOINDEX_FOLLOW
		);
		const indexed = publisherMetadata(publisher, { entries: 3 });
		expect(indexed.robots).toEqual({ index: true, follow: true });
		expect(indexed.alternates?.canonical).toBe("/publishers/acme");
		expect(indexed.description).toContain("by Acme");
	});

	test("a publisher description from data wins over the fallback", () => {
		const data = publisherMetadata(
			{ name: "Acme", slug: "acme", description: "  Rockets and tools. " },
			{ entries: 1 }
		);
		expect(data.description).toBe("Rockets and tools.");
	});

	test("an outlet with stories and no entries is indexed as news", () => {
		const data = publisherMetadata(
			{ name: "TechCrunch", slug: "techcrunch" },
			{ entries: 0, pages: 5, stories: 103 }
		);
		expect(data.robots).toEqual({ index: true, follow: true });
		expect(data.alternates?.canonical).toBe("/publishers/techcrunch");
		expect(data.description).toBe(
			"News stories from TechCrunch on Update Night, newest first."
		);
	});

	test("a publisher page shares its own card, on later pages too", () => {
		const publisher = { name: "The Decoder", slug: "the-decoder" };
		for (const page of [1, 2]) {
			const data = publisherMetadata(publisher, {
				entries: 0,
				page,
				pages: 4,
				stories: 95,
			});
			const images = data.openGraph?.images as { alt: string; url: string }[];
			expect(images[0]?.url).toBe("/og/publisher/the-decoder");
			expect(images[0]?.alt).toBe("The Decoder on Update Night");
			expect(data.twitter?.images).toEqual(["/og/publisher/the-decoder"]);
		}
	});

	test("a publisher with entries and stories names both", () => {
		const data = publisherMetadata(
			{ name: "Acme", slug: "acme" },
			{ entries: 3, pages: 1, stories: 4 }
		);
		expect(data.description).toContain("by Acme, and its news stories");
	});

	test("page 2 of the stories is its own canonical, past the last noindex", () => {
		const publisher = { name: "TechCrunch", slug: "techcrunch" };
		const second = publisherMetadata(publisher, {
			entries: 0,
			page: 2,
			pages: 5,
			stories: 103,
		});
		expect(second.alternates?.canonical).toBe("/publishers/techcrunch?page=2");
		expect(second.robots).toEqual({ index: true, follow: true });
		expect(JSON.stringify(second.title)).toContain("(page 2)");
		const past = publisherMetadata(publisher, {
			entries: 0,
			page: 9,
			pages: 5,
			stories: 103,
		});
		expect(past.robots).toEqual(NOINDEX_FOLLOW);
	});

	test("utility pages are never indexed", () => {
		const data = utilityPageMetadata("Login", "/login");
		expect(data.robots).toEqual(NOINDEX_FOLLOW);
		expect(data.alternates?.canonical).toBe("/login");
	});
});
