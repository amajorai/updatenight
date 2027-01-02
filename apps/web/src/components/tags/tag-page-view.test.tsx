import { expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { TagPageData } from "@/src/lib/tag-page";

// The like button of a story reads the page address, which a static render has
// not got.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/tags/ai-agents",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { TagPageView } = await import("./tag-page-view");

const DATA: TagPageData = {
	entries: [],
	entryCount: 24,
	page: 2,
	pages: 3,
	stories: [
		{
			_id: "674000000000000000000001",
			postedAt: "2026-12-01T00:00:00.000Z",
			sourceName: "Example Wire",
			sourceUrl: "https://news.example.com/a/story",
			summary: "What happened.",
			title: "A tagged story",
		},
	],
	storyCount: 17,
	tag: "ai-agents",
	thin: false,
};

test("shows only the parts that have something, and the way to the other pages", () => {
	const html = renderToStaticMarkup(<TagPageView data={DATA} />);
	expect(html).toContain("#ai-agents");
	expect(html).toContain("24 tools and 17 news stories with this tag");
	expect(html).toContain("A tagged story");
	expect(html).not.toContain('id="tag-tools"');
	expect(html).toContain('href="/tags/ai-agents"');
	expect(html).toContain('href="/tags/ai-agents?page=3"');
	expect(html).toContain("Page 2 of 3");
});
