import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { NewsStory } from "@/src/components/news/news-card";

// The loader is a server action, which a static render does not call.
mock.module("./actions", () => ({ loadStoriesPage: async () => null }));

// The error state reads the app router, which a static render has not got.
mock.module("@/src/components/error-state", () => ({
	ErrorState: ({ description }: { description?: string }) => (
		<div role="alert">{description}</div>
	),
}));

// The like button of a story reads the app router, which a static render has
// not got.
mock.module("next/navigation", () => ({
	unstable_isUnrecognizedActionError: () => false,
	usePathname: () => "/publishers/techcrunch",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { BrandStoriesView } = await import("./brand-stories");

function story(n: number, extra: Partial<NewsStory> = {}): NewsStory {
	return {
		_id: `s${n}`,
		postedAt: "2026-12-01T08:00:00.000Z",
		sourceName: "TechCrunch",
		sourceUrl: `https://techcrunch.com/2026/12/01/story-${n}`,
		summary: `Summary ${n}`,
		title: `Story ${n}`,
		outlet: { name: "TechCrunch", slug: "techcrunch" },
		...extra,
	};
}

describe("BrandStoriesView", () => {
	test("a publisher without stories shows no section", () => {
		const html = renderToStaticMarkup(
			<BrandStoriesView count={0} data={null} page={1} slug="acme" />
		);
		expect(html).toBe("");
	});

	test("stories render as news cards under a heading, then load more on scroll", () => {
		const html = renderToStaticMarkup(
			<BrandStoriesView
				count={30}
				data={{ items: [story(1), story(2)], total: 30 }}
				page={1}
				slug="techcrunch"
			/>
		);
		expect(html).toContain('id="publisher-stories"');
		expect(html).toContain(">Stories</h2>");
		// Card titles sit under the section heading.
		expect(html).toContain("<h3");
		expect(html).toContain("Story 1");
		expect(html).toContain("Story 2");
		expect(html).toContain(
			"https://techcrunch.com/2026/12/01/story-1?ref=updatenight"
		);
		expect(html).toContain('href="/publishers/techcrunch"');
		// Until the script takes over, a plain link leads to the next page.
		expect(html).toContain(">More stories</a>");
		expect(html).toContain('href="/publishers/techcrunch?page=2"');
		expect(html).not.toContain("Page 1 of 2");
	});

	test("one page of stories loads nothing more", () => {
		const html = renderToStaticMarkup(
			<BrandStoriesView
				count={2}
				data={{ items: [story(1), story(2)], total: 2 }}
				page={1}
				slug="techcrunch"
			/>
		);
		expect(html).not.toContain("More stories");
	});

	test("a page past the last one says so and links the newest stories", () => {
		const html = renderToStaticMarkup(
			<BrandStoriesView count={30} data={null} page={9} slug="techcrunch" />
		);
		expect(html).toContain("No stories on this page");
		expect(html).toContain('href="/publishers/techcrunch"');
		expect(html).not.toContain("<h3");
	});

	test("a failed load is an error, never an empty list", () => {
		const html = renderToStaticMarkup(
			<BrandStoriesView count={30} data={null} page={1} slug="techcrunch" />
		);
		expect(html).toContain('role="alert"');
		expect(html).toContain("could not load these stories");
	});
});
