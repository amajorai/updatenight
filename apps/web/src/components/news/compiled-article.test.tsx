import { describe, expect, mock, test } from "bun:test";
import type { NewsCompiled } from "@updatenight/types/news";
import { renderToStaticMarkup } from "react-dom/server";
import type { NewsStory } from "./news-card";

mock.module("next/navigation", () => ({
	usePathname: () => "/news",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { CompiledArticle } = await import("./compiled-article");
const { FeedNewsCard } = await import(
	"@/src/components/community/feed-news-card"
);
const { NewsCard, NewsLead } = await import("./news-card");

const COMPILED: NewsCompiled = {
	compiledAt: "2026-12-01T10:00:00.000Z",
	paragraphs: [
		{
			sentences: [
				{ sources: [0, 1], text: "Acme published Rocket 3." },
				{ sources: [1], text: "It costs <b>20</b> dollars." },
			],
		},
	],
	sources: [
		{ name: "Acme", url: "https://acme.dev/blog/rocket-3" },
		{ name: "Example Press", url: "https://press.example/acme-rocket" },
	],
};

const STORY: NewsStory = {
	_id: "s1",
	postedAt: "2026-12-01T08:00:00.000Z",
	sourceName: "Acme",
	sourceUrl: "https://acme.dev/blog/rocket-3",
	summary: "A summary.",
	title: "Acme releases Rocket 3",
};

const LABEL = "Compiled by AI from 2 sources";
const count = (html: string, part: string) => html.split(part).length - 1;

describe("CompiledArticle", () => {
	const html = renderToStaticMarkup(<CompiledArticle compiled={COMPILED} />);

	test("says that AI compiled it, before the text", () => {
		expect(html).toContain(LABEL);
		expect(html.indexOf(LABEL)).toBeLessThan(
			html.indexOf("Acme published Rocket 3.")
		);
	});

	test("names the reports of every sentence and lists them all with links", () => {
		// Each source: once per sentence it backs, and once in the list.
		expect(
			count(html, 'href="https://acme.dev/blog/rocket-3?ref=updatenight"')
		).toBe(2);
		expect(
			count(html, 'href="https://press.example/acme-rocket?ref=updatenight"')
		).toBe(3);
		expect(count(html, "<li")).toBe(2);
		expect(count(html, "<a ")).toBe(count(html, 'rel="noopener noreferrer"'));
	});

	test("shows article text as text, never as HTML", () => {
		expect(html).not.toContain("<b>");
	});

	test("shows nothing without text", () => {
		expect(
			renderToStaticMarkup(
				<CompiledArticle compiled={{ sources: COMPILED.sources }} />
			)
		).toBe("");
	});
});

describe("a story with a compiled article in a list", () => {
	const places = {
		feed: (story: NewsStory) => <FeedNewsCard story={story} />,
		grid: (story: NewsStory) => <NewsCard story={story} />,
		top: (story: NewsStory) => <NewsLead story={story} />,
	};
	for (const [name, place] of Object.entries(places)) {
		test(`${name}: is marked and opens its page here`, () => {
			const html = renderToStaticMarkup(
				place({ ...STORY, compiled: { sources: COMPILED.sources } })
			);
			expect(html).toContain(LABEL);
			expect(html).toContain('href="/news/s1"');
			expect(html).not.toContain("https://acme.dev/blog/rocket-3?ref");
		});

		test(`${name}: the mark is not on the line of the outlet and the time`, () => {
			const html = renderToStaticMarkup(
				place({ ...STORY, compiled: { sources: COMPILED.sources } })
			);
			const between = html.slice(html.indexOf("<time"), html.indexOf(LABEL));
			expect(between).toContain("</p>");
		});

		test(`${name}: a plain story has no mark and opens its source`, () => {
			const html = renderToStaticMarkup(place(STORY));
			expect(html).not.toContain("Compiled by AI");
			expect(html).toContain("https://acme.dev/blog/rocket-3?ref=updatenight");
		});
	}
});
