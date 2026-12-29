import { describe, expect, it } from "bun:test";
import { type Feed, FRESH_MS, isFresh, mergeFeed, NEWS_COUNT, parseFeed, toEntries, toStories } from "./newtab-feed";
import { timeAgo } from "./time-ago";

const story = (n: number, extra: object = {}) => ({
	_id: `n-${n}`,
	title: `Story ${n}`,
	summary: "What happened.",
	sourceUrl: `https://www.paper.example/${n}`,
	sourceName: "Paper",
	postedAt: new Date(Date.UTC(2026, 0, n)).toISOString(),
	image: "https://pictures.example/a.webp",
	...extra,
});
const tool = (extra: object = {}) => ({
	_id: "t-1",
	kind: "tool",
	slug: "inkpad",
	name: "Inkpad",
	tagline: "Write long documents.",
	ogImage: "https://pictures.example/t.png",
	logo: null,
	...extra,
});

describe("what the new tab shows from the API", () => {
	it("puts the newest stories first and stops at the page's count", () => {
		const stories = toStories([1, 9, 3, 4, 5, 6, 7, 8].map((n) => story(n)));
		expect(stories.map((s) => s.id).slice(0, 3)).toEqual(["n-9", "n-8", "n-7"]);
		expect(stories).toHaveLength(NEWS_COUNT);
	});

	it("leaves out what it cannot link to, and pictures that are not web addresses", () => {
		const stories = toStories([
			story(1, { sourceUrl: "javascript:alert(1)" }),
			story(2, { title: " " }),
			null,
			story(4, { image: "data:image/png;base64,AAAA", sourceName: "" }),
		]);
		expect(stories).toHaveLength(1);
		expect(stories[0]).toMatchObject({ id: "n-4", image: null, source: "paper.example" });
		expect(toStories({ items: [] })).toEqual([]);
	});

	it("keeps only entries that have a page on Update Night", () => {
		const entries = toEntries([tool({ kind: "component", _id: "c-1" }), tool({ slug: "" }), tool()]);
		expect(entries).toEqual([
			{
				id: "t-1",
				kind: "tool",
				name: "Inkpad",
				tagline: "Write long documents.",
				url: "https://updatenight.com/tools/inkpad",
				image: "https://pictures.example/t.png",
				logo: null,
			},
		]);
	});
});

describe("the stored feed", () => {
	const old: Feed = { at: 1000, news: toStories([story(1)]), tools: toEntries([tool()]) };

	it("reads back what was stored and drops anything it does not know", () => {
		expect(parseFeed(JSON.parse(JSON.stringify(old)))).toEqual(old);
		expect(parseFeed(undefined)).toBeNull();
		expect(parseFeed({ at: "today", news: [], tools: [] })).toBeNull();
		expect(parseFeed({ ...old, news: [{ id: 5 }, null] })?.news).toEqual([]);
	});

	it("keeps the part that failed to load, and asks again next time", () => {
		const tools = toEntries([tool({ _id: "t-2" })]);
		const merged = mergeFeed(old, { news: null, tools }, 9000);
		expect(merged).toEqual({ at: 1000, news: old.news, tools });
		expect(mergeFeed(null, { news: null, tools }, 9000)).toEqual({ at: 0, news: [], tools });
		expect(mergeFeed(old, { news: [], tools }, 9000).at).toBe(9000);
	});

	it("is fresh for a few minutes, and never when its time is in the future", () => {
		expect(isFresh(old, 1000 + FRESH_MS - 1)).toBe(true);
		expect(isFresh(old, 1000 + FRESH_MS)).toBe(false);
		expect(isFresh(old, 500)).toBe(false);
		expect(isFresh(null, 1000)).toBe(false);
	});
});

describe("timeAgo", () => {
	it("counts in hours, then days", () => {
		const now = Date.UTC(2026, 0, 10, 12);
		expect(timeAgo("2026-01-10T11:30:00Z", now)).toBe("just now");
		expect(timeAgo("2026-01-10T09:00:00Z", now)).toBe("3h ago");
		expect(timeAgo("2026-01-08T11:00:00Z", now)).toBe("2d ago");
		expect(timeAgo("not a date", now)).toBe("");
	});
});
