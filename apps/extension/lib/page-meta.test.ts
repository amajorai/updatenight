import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { readPageMeta } from "./page-meta";

// What a save takes from the page, over a stand-in for the page itself.

const META_NAME = /^meta\[property="([^"]+)"/;

interface Page {
	canonical?: string;
	/** The address of the last page load. */
	loaded: string;
	metas: Record<string, string>;
	/** The address now. */
	now: string;
	title: string;
}

const world = globalThis as unknown as Record<"document" | "location" | "window", unknown>;
const original = { document: world.document, location: world.location, window: world.window };
let page: Page;
let entries: { mockRestore: () => void };

const element = (value: string) => ({ getAttribute: () => value });

beforeEach(() => {
	entries = spyOn(performance, "getEntriesByType").mockImplementation(
		() => [{ name: page.loaded }] as unknown as PerformanceEntryList
	);
});

afterEach(() => {
	entries.mockRestore();
	Object.assign(world, original);
});

function read(next: Page) {
	page = next;
	const metaOf = (selector: string) => page.metas[META_NAME.exec(selector)?.[1] ?? ""];
	world.location = { href: page.now };
	world.window = { getSelection: () => null };
	world.document = {
		baseURI: page.now,
		title: page.title,
		querySelector: (selector: string) => {
			if (selector.startsWith("link")) return page.canonical ? element(page.canonical) : null;
			const content = metaOf(selector);
			return content ? element(content) : null;
		},
		querySelectorAll: (selector: string) => {
			const content = metaOf(selector);
			return content ? [element(content)] : [];
		},
	};
	return readPageMeta();
}

const firstVideo = {
	"og:title": "First video",
	"og:description": "About the first video.",
	"og:image": "https://img.example.com/1.jpg",
	"og:site_name": "Videos",
	"og:url": "https://video.example.com/watch?v=1",
	keywords: "first",
};

describe("a site that changes pages without a page load", () => {
	it("does not save the next page under the words and picture of the first", () => {
		const meta = read({
			loaded: "https://video.example.com/watch?v=1",
			now: "https://video.example.com/watch?v=2",
			title: "Second video - Videos",
			canonical: "https://video.example.com/watch?v=2",
			metas: firstVideo,
		});
		expect(meta).toMatchObject({
			url: "https://video.example.com/watch?v=2",
			canonicalUrl: "https://video.example.com/watch?v=2",
			title: "Second video - Videos",
			description: "",
			cover: null,
			siteName: "Videos",
			keywords: [],
		});
	});

	it("does not take the address of the first page, which would find its save", () => {
		const meta = read({
			loaded: "https://docs.example.com/start/",
			now: "https://docs.example.com/install",
			title: "Install",
			canonical: "https://docs.example.com/start",
			metas: { "og:title": "Start", "og:image": "https://img.example.com/start.png" },
		});
		expect(meta).toMatchObject({ canonicalUrl: null, title: "Install", cover: null });
	});

	it("reads the head again when the site has updated it", () => {
		const meta = read({
			loaded: "https://code.example.com/a/b",
			now: "https://code.example.com/a/b/issues",
			title: "Issues in a/b",
			metas: {
				"og:title": "Issues in a/b",
				"og:image": "https://img.example.com/b.png",
				"og:url": "https://code.example.com/a/b",
			},
		});
		expect(meta).toMatchObject({ title: "Issues in a/b", cover: "https://img.example.com/b.png" });
	});
});

describe("a page that was loaded", () => {
	it("keeps its own head", () => {
		const address = "https://video.example.com/watch?v=1";
		const meta = read({ loaded: address, now: address, title: "1", canonical: address, metas: firstVideo });
		expect(meta).toMatchObject({
			canonicalUrl: address,
			title: "First video",
			description: "About the first video.",
			cover: "https://img.example.com/1.jpg",
			keywords: ["first"],
		});
	});

	it("keeps it when only a tab or a filter in the address changes", () => {
		const meta = read({
			loaded: "https://example.com/pricing",
			now: "https://example.com/pricing?plan=team#faq",
			title: "Plans",
			canonical: "https://example.com/pricing",
			metas: { "og:title": "Pricing", "og:url": "https://example.com/pricing" },
		});
		expect(meta).toMatchObject({ canonicalUrl: "https://example.com/pricing", title: "Pricing" });
	});
});
