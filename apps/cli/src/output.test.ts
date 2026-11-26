import { describe, expect, test } from "bun:test";
import type { Entry, NewsItem } from "./api.ts";
import {
	formatEntryOutput,
	formatNewsOutput,
	formatSearchOutput,
	toDisplayEntry,
	toDisplayNewsItem,
} from "./output.ts";

const ESCAPE = "\u001b";
const BELL = "\u0007";
const SINGLE_CHARACTER_CSI = "\u009b";
const CONTROL_CHARACTER_EXCEPT_LINE_FEED = /[^\P{Cc}\n]/u;
const CONTROL_CHARACTER_EXCEPT_LINE_FEED_AND_TAB = /[^\P{Cc}\n\t]/u;

const hostileEntry: Entry = {
	kind: "tool",
	slug: "vector-search",
	name: `Vector${ESCAPE}[31m Search${BELL}`,
	tagline: `Fast${ESCAPE}]0;owned${BELL} search\r\nInstall: something else`,
	pricing: `free${SINGLE_CHARACTER_CSI}2J`,
	categories: [`Search${ESCAPE}[2J`],
	homepageUrl: `https://vectors.example/${ESCAPE}[1A`,
	installSnippet: `bun add vector-search\r\n\tbun run setup${ESCAPE}[2K`,
	description: `First line\nSecond line${ESCAPE}[5m`,
	repoUrl: `https://code.example/vector${BELL}`,
	docsUrl: null,
	componentLibrarySlug: null,
	componentSlug: null,
};

const hostileNews: NewsItem = {
	title: `Release${ESCAPE}[31m notes`,
	summary: `Summary${ESCAPE}[2J\r\nwith a second line`,
	sourceName: `Update${BELL} Night`,
	sourceUrl: `https://news.example/release${SINGLE_CHARACTER_CSI}1m`,
	topics: [`LLMs${ESCAPE}[0m`, "MCP"],
	postedAt: "2026-09-25T10:00:00.000Z",
};

describe("display copies", () => {
	test("clean an entry without changing what identifies it", () => {
		const entry = toDisplayEntry(hostileEntry);

		expect(entry.kind).toBe("tool");
		expect(entry.slug).toBe("vector-search");
		expect(entry.name).toBe("Vector[31m Search");
		expect(entry.tagline).toBe("Fast]0;owned searchInstall: something else");
		expect(entry.pricing).toBe("free2J");
		expect(entry.categories).toEqual(["Search[2J"]);
		expect(entry.homepageUrl).toBe("https://vectors.example/[1A");
		expect(entry.installSnippet).toBe(
			"bun add vector-search\n\tbun run setup[2K",
		);
		expect(entry.description).toBe("First line\nSecond line[5m");
		expect(entry.repoUrl).toBe("https://code.example/vector");
		expect(entry.docsUrl).toBeNull();
		expect(hostileEntry.name).toContain(ESCAPE);
	});

	test("clean a news item", () => {
		expect(toDisplayNewsItem(hostileNews)).toEqual({
			title: "Release[31m notes",
			summary: "Summary[2J\nwith a second line",
			sourceName: "Update Night",
			sourceUrl: "https://news.example/release1m",
			topics: ["LLMs[0m", "MCP"],
			postedAt: "2026-09-25T10:00:00.000Z",
		});
	});
});

describe("command output", () => {
	test("plain text output carries no control characters from the API", () => {
		const search = formatSearchOutput(
			"vector",
			{ items: [hostileEntry], total: 1, page: 1, limit: 20, pages: 1 },
			false,
		);
		const entry = formatEntryOutput(hostileEntry, false);
		const news = formatNewsOutput({ items: [hostileNews] }, false);

		for (const output of [search, entry, news]) {
			expect(CONTROL_CHARACTER_EXCEPT_LINE_FEED_AND_TAB.test(output)).toBe(
				false,
			);
		}
		expect(search).toContain("Vector[31m Search  [tool]  free2J");
		expect(search).toContain("  Fast]0;owned searchInstall: something else");
		expect(entry).toContain("Install:\nbun add vector-search\n\tbun run setup");
		expect(news).toContain("Release[31m notes");
		expect(news).toContain("  Summary[2J\nwith a second line");
		expect(formatSearchOutput(`a${ESCAPE}[2J`, { items: [] }, false)).toBe(
			"No entries found for: a[2J",
		);
	});

	test("JSON output escapes control characters and keeps the data", () => {
		const search = formatSearchOutput(
			"vector",
			{ items: [hostileEntry], total: 1 },
			true,
		);
		const entry = formatEntryOutput(hostileEntry, true);
		const news = formatNewsOutput({ items: [hostileNews] }, true);

		for (const output of [search, entry, news]) {
			expect(CONTROL_CHARACTER_EXCEPT_LINE_FEED.test(output)).toBe(false);
		}
		expect(JSON.parse(entry)).toEqual(hostileEntry);
		expect(JSON.parse(news)).toEqual({ items: [hostileNews] });
		expect(JSON.parse(search)).toEqual({
			query: "vector",
			items: [hostileEntry],
			total: 1,
		});
	});
});
