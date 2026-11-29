import { describe, expect, test } from "bun:test";
import { NOINDEX_FOLLOW } from "./metadata";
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
			"application/rss+xml": "/tools/feed.xml",
		});
	});

	test("static pages carry their own canonical and og url", () => {
		expect(pricingMetadata.alternates?.canonical).toBe("/pricing");
		expect(pricingMetadata.openGraph?.url).toBe("/pricing");
	});

	test("a publisher without entries is noindex, with entries indexed", () => {
		const publisher = { name: "Acme", slug: "acme" };
		expect(publisherMetadata(publisher, 0).robots).toEqual(NOINDEX_FOLLOW);
		const indexed = publisherMetadata(publisher, 3);
		expect(indexed.robots).toEqual({ index: true, follow: true });
		expect(indexed.alternates?.canonical).toBe("/publishers/acme");
		expect(indexed.description).toContain("by Acme");
	});

	test("a publisher description from data wins over the fallback", () => {
		const data = publisherMetadata(
			{ name: "Acme", slug: "acme", description: "  Rockets and tools. " },
			1
		);
		expect(data.description).toBe("Rockets and tools.");
	});

	test("utility pages are never indexed", () => {
		const data = utilityPageMetadata("Login", "/login");
		expect(data.robots).toEqual(NOINDEX_FOLLOW);
		expect(data.alternates?.canonical).toBe("/login");
	});
});
