import { describe, expect, test } from "bun:test";
import {
	PRICING_DESCRIPTION,
	PRO_FROM_PER_DAY,
} from "@updatenight/config/pricing-tiers";
import { DESCRIPTION_MAX, NOINDEX_FOLLOW } from "./metadata";
import {
	homeMetadata,
	pricingMetadata,
	publisherMetadata,
	toolsListMetadata,
	utilityPageMetadata,
} from "./pages";

describe("page metadata", () => {
	test("home is indexed with the root canonical", async () => {
		const data = await homeMetadata({ searchParams: Promise.resolve({}) });
		expect(data.alternates?.canonical).toBe("/");
		expect(data.robots).toEqual({ index: true, follow: true });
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
