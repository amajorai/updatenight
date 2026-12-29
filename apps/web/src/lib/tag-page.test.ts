import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fetchTagPage, tagCounts, tagFromAddress } from "./tag-page";

const realFetch = globalThis.fetch;
const realServer = process.env.NEXT_PUBLIC_SERVER_URL;
let asked: string[] = [];
let entries: { items: unknown[]; total: number };
let news: { items: unknown[]; total: number };

beforeEach(() => {
	asked = [];
	entries = { items: [], total: 0 };
	news = { items: [], total: 0 };
	process.env.NEXT_PUBLIC_SERVER_URL = "https://api.example.com";
	globalThis.fetch = ((url: string) => {
		asked.push(url.replace("https://api.example.com", ""));
		return Promise.resolve(
			Response.json(url.includes("/api/news") ? news : entries)
		);
	}) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	if (realServer === undefined) {
		delete process.env.NEXT_PUBLIC_SERVER_URL;
	} else {
		process.env.NEXT_PUBLIC_SERVER_URL = realServer;
	}
});

const story = (id: string, topics: string[]) => ({ _id: id, topics });

describe("tagFromAddress", () => {
	test("every spelling in an address gives the main form", () => {
		expect(tagFromAddress("ai-agents")).toBe("ai-agents");
		expect(tagFromAddress("agents")).toBe("ai-agents");
		expect(tagFromAddress("AI%20Agents")).toBe("ai-agents");
		expect(tagFromAddress("C%2B%2B")).toBe("cpp");
	});

	test("an address without a tag gives nothing", () => {
		expect(tagFromAddress("%E0%A4%A")).toBe("");
		expect(tagFromAddress("%21%21")).toBe("");
	});
});

describe("fetchTagPage", () => {
	test("asks for the tag only and counts the pages of the longer list", async () => {
		entries = { items: [{ _id: "e1" }], total: 25 };
		news = { items: [story("n1", ["ai-agents", "openai"])], total: 17 };
		const data = await fetchTagPage("ai-agents", 2);
		expect(asked).toEqual([
			"/api/entries?tags=ai-agents&page=2&limit=24",
			"/api/news?topic=ai-agents&page=2&limit=8",
		]);
		expect(data).toMatchObject({
			entryCount: 25,
			page: 2,
			pages: 3,
			storyCount: 17,
			thin: false,
		});
	});

	test("never shows stories without the tag", async () => {
		entries = { items: [{ _id: "e1" }], total: 1 };
		news = { items: [story("n1", ["ai-policy"])], total: 40 };
		expect(await fetchTagPage("policy", 1)).toMatchObject({
			pages: 1,
			stories: [],
			storyCount: 0,
			thin: true,
		});
	});

	test("is null when nothing carries the tag", async () => {
		expect(await fetchTagPage("nothing-here", 1)).toBeNull();
		asked = [];
		expect(await fetchTagPage("ai-agents", 99_999)).toBeNull();
		expect(asked).toEqual([]);
	});
});

test("the counts are said in plain words", () => {
	expect(tagCounts({ entryCount: 1, storyCount: 0 })).toBe("1 tool");
	expect(tagCounts({ entryCount: 1200, storyCount: 1 })).toBe(
		"1,200 tools and 1 news story"
	);
});
