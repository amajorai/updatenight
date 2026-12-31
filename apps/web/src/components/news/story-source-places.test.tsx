import { describe, expect, mock, test } from "bun:test";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { NewsStory } from "./news-card";

// The like button of a story reads the app router, which a static render has
// not got.
mock.module("next/navigation", () => ({
	usePathname: () => "/news",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { FeedNewsCard } = await import(
	"@/src/components/community/feed-news-card"
);
const { HomeNewsBoard } = await import("@/src/components/home/home-news-board");
const { NewsItem } = await import("@/src/components/news-item");
const { NewsCard, NewsLead } = await import("./news-card");

const LINKED: NewsStory = {
	_id: "s1",
	image: "https://cdn.example.com/s1.jpg",
	outlet: {
		logo: "https://cdn.example.com/tc.png",
		name: "TechCrunch",
		slug: "techcrunch",
	},
	postedAt: "2026-12-01T08:00:00.000Z",
	sourceName: "TechCrunch",
	sourceUrl: "https://techcrunch.com/2026/12/01/story",
	summary: "A summary.",
	title: "A linked story",
};

const PLAIN: NewsStory = {
	_id: "s2",
	postedAt: "2026-12-01T09:00:00.000Z",
	sourceName: "Some Blog",
	sourceUrl: "https://someblog.example/post",
	summary: "",
	title: "A plain story",
};

const LINK_TAG_RE = /<a[\s>]|<\/a>/g;
const PROFILE_HREF_RE = /href="\/publishers\/techcrunch"/g;
const NO_TAB_RE = /tabindex="-1"/g;

/** The deepest nesting of links in the markup: 1 when none sits in another. */
function linkDepth(html: string): number {
	let depth = 0;
	let deepest = 0;
	for (const tag of html.match(LINK_TAG_RE) ?? []) {
		depth += tag === "</a>" ? -1 : 1;
		deepest = Math.max(deepest, depth);
	}
	return deepest;
}

const PLACES: [string, (story: NewsStory) => ReactElement][] = [
	["news card", (story) => <NewsCard story={story} />],
	["top story", (story) => <NewsLead story={story} />],
	["feed row", (story) => <FeedNewsCard story={story} />],
	["home board", (story) => <HomeNewsBoard news={[story]} />],
	["news item", (story) => <NewsItem item={story} />],
];

describe("every place a story shows its source", () => {
	for (const [name, render] of PLACES) {
		test(`${name} links the outlet, never inside another link`, () => {
			const html = renderToStaticMarkup(render(LINKED));
			expect(linkDepth(html)).toBe(1);
			expect(html).toContain('href="/publishers/techcrunch"');
			expect(html).toContain("ref=updatenight");
		});

		test(`${name} shows a story without an outlet as before`, () => {
			const html = renderToStaticMarkup(render(PLAIN));
			expect(linkDepth(html)).toBe(1);
			expect(html).not.toContain("/publishers/");
			expect(html).toContain("A plain story");
		});
	}

	test("the no-picture tile shows the outlet's logo and name, as no link", () => {
		const html = renderToStaticMarkup(
			<NewsCard story={{ ...LINKED, image: undefined }} />
		);
		expect(html).toContain('src="https://cdn.example.com/tc.png"');
		// One profile link (the line under the tile) and the title.
		expect(html.match(PROFILE_HREF_RE)?.length).toBe(1);
	});

	test("a card waits with its picture, unless the page opens with it", () => {
		const waits = renderToStaticMarkup(<NewsCard story={LINKED} />);
		const first = renderToStaticMarkup(<NewsCard priority story={LINKED} />);
		expect(waits).not.toContain('fetchPriority="high"');
		expect(first).toContain('fetchPriority="high"');
	});

	test("the feed row's picture link stays out of the tab order", () => {
		const html = renderToStaticMarkup(<FeedNewsCard story={LINKED} />);
		expect(html.match(PROFILE_HREF_RE)?.length).toBe(2);
		expect(html.match(NO_TAB_RE)?.length).toBe(1);
	});
});
