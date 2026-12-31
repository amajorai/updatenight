import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { splitTopStories } from "@/src/lib/news-top";
import type { NewsStory } from "./news-card";

// The like button of a story reads the app router, which a static render has
// not got.
mock.module("next/navigation", () => ({
	usePathname: () => "/news",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { dotState, NewsTopStories, wrapIndex } = await import(
	"./news-top-stories"
);

const story = (id: string, image?: string): NewsStory => ({
	_id: id,
	image,
	postedAt: "2026-12-07T10:00:00.000Z",
	sourceName: "Example Wire",
	sourceUrl: `https://news.example.com/${id}`,
	summary: `Summary ${id}`,
	title: `Title ${id}`,
});

describe("splitTopStories", () => {
	test("takes the newest stories with a picture, at most five", () => {
		const stories = [
			story("a", "https://img.example.com/a.png"),
			story("b"),
			story("c", "https://img.example.com/c.png"),
			story("d", "https://img.example.com/d.png"),
			story("e", "https://img.example.com/e.png"),
			story("f", "https://img.example.com/f.png"),
			story("g", "https://img.example.com/g.png"),
		];
		const { rest, top } = splitTopStories(stories);
		expect(top.map((s) => s._id)).toEqual(["a", "c", "d", "e", "f"]);
		expect(rest.map((s) => s._id)).toEqual(["b", "g"]);
	});

	test("no pictures means no top stories and the order is kept", () => {
		const stories = [story("a"), story("b")];
		const { rest, top } = splitTopStories(stories);
		expect(top).toEqual([]);
		expect(rest).toEqual(stories);
	});
});

describe("carousel steps", () => {
	test("wraps round both ways", () => {
		expect(wrapIndex(4, 1, 5)).toBe(0);
		expect(wrapIndex(0, -1, 5)).toBe(4);
		expect(wrapIndex(2, 1, 5)).toBe(3);
	});

	test("dots before the current one are past, after it next", () => {
		expect([0, 1, 2, 3].map((d) => dotState(d, 2))).toEqual([
			"past",
			"past",
			"active",
			"next",
		]);
	});
});

describe("NewsTopStories", () => {
	const stories = ["a", "b", "c"].map((id) =>
		story(id, `https://img.example.com/${id}.png`)
	);
	const html = renderToStaticMarkup(<NewsTopStories stories={stories} />);

	test("shows the first story and hides the others from assistive tech", () => {
		expect(html.match(/aria-roledescription="slide"/g)?.length).toBe(3);
		expect(
			html.match(/aria-hidden="true"[^>]*aria-label="\d of 3"/g)?.length
		).toBe(2);
		expect(html.match(/inert=""/g)?.length).toBe(2);
	});

	test("a long name in a title breaks instead of being cut off", () => {
		const titles = html.match(/<h2 class="[^"]*"/g) ?? [];
		expect(titles).toHaveLength(3);
		for (const title of titles) {
			expect(title).toContain("break-words");
		}
	});

	test("one dot per story, one timed fill, and arrows", () => {
		expect(html.match(/class="news-top-dot"/g)?.length).toBe(3);
		expect(html.match(/class="news-top-fill"/g)?.length).toBe(1);
		expect(html).toContain('aria-label="Next top story"');
		expect(html).toContain('aria-label="Previous top story"');
		expect(html).toContain("--news-top-delay:7s");
	});
});
