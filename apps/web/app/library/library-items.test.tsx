import { describe, expect, mock, test } from "bun:test";
import type { SavedItem, SavedItemsPage } from "@updatenight/types";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/library",
	useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { LibraryClient } = await import("./library-client");

const ITEMS: SavedItem[] = [
	{
		by: "Nell Tarn",
		id: "66db00000000000000000101",
		kind: "post",
		postedAt: "2026-06-01T10:00:00.000Z",
		text: "Shipped **it** today",
		title: null,
		type: "post",
	},
	{
		by: "Nell Tarn",
		id: "66db00000000000000000102",
		kind: "article",
		postedAt: "2026-06-01T10:00:00.000Z",
		text: "Long text",
		title: "How we ship",
		type: "post",
	},
	{
		by: "Some Blog",
		id: "66db00000000000000000103",
		postedAt: "2026-06-01T10:00:00.000Z",
		text: "",
		title: "A launch",
		type: "news",
	},
];

const library = (items: SavedItemsPage | null) =>
	renderToStaticMarkup(
		<LibraryClient
			authenticated
			initialCollections={[]}
			items={items}
			pageCounts={{ byFolder: {}, unfiled: 0 }}
			pages={{ items: [], nextBefore: null }}
			saves={[]}
		/>
	);

describe("saved posts and stories", () => {
	test("are listed, each with a link to its own page", () => {
		const html = library({ items: ITEMS, nextBefore: null, total: 3 });
		expect(html).toContain("Saved posts and stories");
		expect(html).toContain("Shipped it today");
		expect(html).toContain('href="/articles/66db00000000000000000102"');
		expect(html).toContain('href="/news/66db00000000000000000103"');
		expect(html).toContain('aria-label="Remove A launch from Saved"');
		// The list is not empty, whatever the directory saves are.
		expect(html).not.toContain("Nothing saved yet");
		expect(html).not.toContain("Show more");
	});

	test("offer the rest when more are saved", () => {
		const html = library({ items: ITEMS, nextBefore: "x", total: 90 });
		expect(html).toContain("Show more");
		expect(html).toContain(">90<");
	});

	test("say so when they did not load, and stay away when there are none", () => {
		expect(library(null)).toContain("Saved posts did not load");
		const empty = library({ items: [], nextBefore: null, total: 0 });
		expect(empty).not.toContain("Saved posts and stories");
		expect(empty).toContain("Nothing saved yet");
	});
});
