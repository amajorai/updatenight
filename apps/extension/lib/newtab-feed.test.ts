import { describe, expect, it } from "bun:test";
import {
	type Feed,
	FRESH_MS,
	foundSummary,
	isFresh,
	isLeftOpen,
	LEFT_OPEN_MS,
	mergeFeed,
	NEWS_COUNT,
	parseFeed,
	toEntries,
	toFoundStories,
	toStories,
	within,
} from "./newtab-feed";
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

	it("keeps the order of a search, which has the best match first", () => {
		const found = toFoundStories([story(2), story(9), story(5, { sourceUrl: "ftp://x" }), story(4)], 2);
		expect(found.map((s) => s.id)).toEqual(["n-2", "n-9"]);
	});

	it("links component libraries and their components to their own pages", () => {
		const entries = toEntries([
			tool({ _id: "l-1", kind: "component-library", slug: "quiet-ui" }),
			tool({
				_id: "c-1",
				kind: "component",
				slug: "quiet-ui-date-field",
				componentLibrarySlug: "quiet-ui",
				componentSlug: "date-field",
			}),
		]);
		expect(entries.map((e) => e.url)).toEqual([
			"https://updatenight.com/libraries/quiet-ui",
			"https://updatenight.com/libraries/quiet-ui/date-field",
		]);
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

	it("is asked for again in a tab that was left open", () => {
		expect(isLeftOpen(old, 1000 + LEFT_OPEN_MS - 1)).toBe(false);
		expect(isLeftOpen(old, 1000 + LEFT_OPEN_MS)).toBe(true);
		expect(isLeftOpen(old, 500)).toBe(true);
		expect(isLeftOpen(null, 1000)).toBe(true);
	});
});

describe("a search", () => {
	it("gives up on an answer that never comes, and passes the others on", async () => {
		const never = new Promise<string>(() => undefined);
		expect(await within(never, 5).catch((error: unknown) => error)).toBeInstanceOf(Error);
		expect(await within(Promise.resolve("here"), 1000)).toBe("here");
		const refused = new Error("Busy");
		expect(await within(Promise.reject(refused), 1000).catch((error: unknown) => error)).toBe(refused);
	});

	it("does not call a half that failed an empty one", () => {
		expect(foundSummary(3, 0)).toBe("Found 3 in the directory. Found 0 in the news.");
		expect(foundSummary(null, 2)).toBe("The directory could not load. Found 2 in the news.");
		expect(foundSummary(2, null)).toBe("Found 2 in the directory. The news could not load.");
	});
});

describe("timeAgo", () => {
	it("counts in hours, days, months, then years", () => {
		const now = Date.UTC(2026, 0, 10, 12);
		expect(timeAgo("2026-01-10T11:30:00Z", now)).toBe("just now");
		expect(timeAgo("2026-01-10T09:00:00Z", now)).toBe("3h ago");
		expect(timeAgo("2026-01-08T11:00:00Z", now)).toBe("2d ago");
		expect(timeAgo("2025-12-12T12:00:00Z", now)).toBe("29d ago");
		expect(timeAgo("2025-12-11T12:00:00Z", now)).toBe("1mo ago");
		expect(timeAgo("2025-01-11T12:00:00Z", now)).toBe("12mo ago");
		expect(timeAgo("2023-12-01T12:00:00Z", now)).toBe("2y ago");
		expect(timeAgo("not a date", now)).toBe("");
	});
});
