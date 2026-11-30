import { describe, expect, test } from "bun:test";
import {
	CATALOG_INDEX_VERSION,
	CATALOG_MAX_NEWS,
	CATALOG_REFRESH_MS,
	type CatalogEntry,
	type CatalogIndex,
	catalogEntryPath,
	catalogViewFor,
	findEntryByPath,
	listByKinds,
	parseCatalogIndex,
	queryTerms,
	scoreEntry,
	searchCatalog,
	searchNews,
	shouldRefreshCatalog,
} from "./catalog";
import { isOfflinePage } from "./page-policy";

function entry(
	partial: Partial<CatalogEntry> & { name: string }
): CatalogEntry {
	const slug = partial.name.toLowerCase().replaceAll(" ", "-");
	return {
		categories: [],
		id: `id-${slug}`,
		kind: "tool",
		pricing: "unknown",
		slug,
		tagline: "",
		tags: [],
		...partial,
	};
}

function indexOf(entries: CatalogEntry[]): CatalogIndex {
	return { entries, generatedAt: "2026-11-29T00:00:00.000Z", news: [] };
}

describe("reading the answer of the API", () => {
	const good = {
		categories: ["Agents"],
		id: "a1",
		kind: "tool",
		name: "Agent Kit",
		pricing: "free",
		slug: "agent-kit",
		tagline: "Build agents",
		tags: ["agents", "sdk"],
	};

	test("a good answer is read as it is", () => {
		const index = parseCatalogIndex({
			entries: [good],
			generatedAt: "2026-11-29T00:00:00.000Z",
			news: [
				{
					date: "2026-11-28T10:00:00.000Z",
					id: "n1",
					source: "Example",
					title: "A release",
					url: "https://example.com/a",
				},
			],
			truncated: false,
			version: CATALOG_INDEX_VERSION,
		});
		expect(index?.entries).toEqual([good as CatalogEntry]);
		expect(index?.news).toHaveLength(1);
	});

	test("an answer of another version or shape is not read", () => {
		for (const value of [
			null,
			"text",
			[],
			{ entries: [], news: [], version: 2 },
			{ entries: {}, news: [], version: CATALOG_INDEX_VERSION },
			{ entries: [], version: CATALOG_INDEX_VERSION },
		]) {
			expect(parseCatalogIndex(value)).toBeNull();
		}
	});

	test("items of an unknown shape are dropped, the rest is kept", () => {
		const index = parseCatalogIndex({
			entries: [
				good,
				null,
				"x",
				{ ...good, kind: "admin" },
				{ ...good, slug: "../admin" },
				{ ...good, slug: "a/b" },
				{ ...good, name: "" },
				{ ...good, id: 5 },
				// A component needs both slugs.
				{ ...good, kind: "component", librarySlug: "ui" },
			],
			news: [
				{ id: "n1", title: "Script link", url: "javascript:alert(1)" },
				{ id: "n2", title: "Data link", url: "data:text/html,x" },
				{ id: "n3", title: "", url: "https://example.com" },
				{ id: "n4", title: "Kept", url: "https://example.com/kept" },
			],
			version: CATALOG_INDEX_VERSION,
		});
		expect(index?.entries.map((item) => item.slug)).toEqual(["agent-kit"]);
		expect(index?.news.map((item) => item.id)).toEqual(["n4"]);
	});

	test("unknown pricing becomes unknown, extra fields are not copied", () => {
		const index = parseCatalogIndex({
			entries: [{ ...good, email: "a@example.com", pricing: "gold" }],
			news: [],
			version: CATALOG_INDEX_VERSION,
		});
		expect(index?.entries[0]?.pricing).toBe("unknown");
		expect(Object.keys(index?.entries[0] ?? {})).not.toContain("email");
	});

	test("the news list is cut at the limit", () => {
		const news = Array.from({ length: CATALOG_MAX_NEWS + 20 }, (_, i) => ({
			id: `n${i}`,
			title: `Title ${i}`,
			url: "https://example.com/n",
		}));
		const index = parseCatalogIndex({
			entries: [],
			news,
			version: CATALOG_INDEX_VERSION,
		});
		expect(index?.news).toHaveLength(CATALOG_MAX_NEWS);
	});
});

describe("the page of an entry", () => {
	test("one path per kind, as the app routes them", () => {
		expect(catalogEntryPath(entry({ name: "Cursor" }))).toBe("/tools/cursor");
		expect(catalogEntryPath(entry({ kind: "skill", name: "Review" }))).toBe(
			"/skills/review"
		);
		expect(catalogEntryPath(entry({ kind: "mcp", name: "Files" }))).toBe(
			"/mcp/files"
		);
		expect(
			catalogEntryPath(entry({ kind: "component-library", name: "Aceternity" }))
		).toBe("/libraries/aceternity");
		expect(
			catalogEntryPath(
				entry({
					componentSlug: "bento-grid",
					kind: "component",
					librarySlug: "aceternity",
					name: "Bento Grid",
				})
			)
		).toBe("/libraries/aceternity/bento-grid");
	});

	test("every such path is a page the worker may keep", () => {
		for (const kind of ["tool", "skill", "mcp", "component-library"] as const) {
			expect(isOfflinePage(catalogEntryPath(entry({ kind, name: "X" })))).toBe(
				true
			);
		}
	});
});

describe("search scoring", () => {
	const index = indexOf([
		entry({ name: "Prompt Lab", tagline: "Test prompts with an agent" }),
		entry({ name: "Workbench", tags: ["agent"] }),
		entry({ name: "Agent Kit", tagline: "Build things" }),
		entry({ name: "Reagent", tagline: "Chemistry" }),
		entry({ name: "Agent", tagline: "The shortest name" }),
		entry({ kind: "skill", name: "Super Agent Skill" }),
		entry({ name: "Unrelated", tagline: "Nothing here" }),
	]);

	test("the name comes first, then the tagline, then the tags", () => {
		expect(searchCatalog(index, "agent").map((item) => item.name)).toEqual([
			"Agent",
			"Agent Kit",
			"Super Agent Skill",
			"Reagent",
			"Prompt Lab",
			"Workbench",
		]);
	});

	test("every word of the query must be found", () => {
		expect(
			searchCatalog(index, "agent build").map((item) => item.name)
		).toEqual(["Agent Kit"]);
		expect(searchCatalog(index, "agent zebra")).toEqual([]);
	});

	test("upper case and extra spaces do not matter, an empty query finds nothing", () => {
		expect(queryTerms("  AGENT   Kit ")).toEqual(["agent", "kit"]);
		expect(searchCatalog(index, "  AGENT   Kit ")).toHaveLength(1);
		expect(searchCatalog(index, "   ")).toEqual([]);
		expect(scoreEntry(index.entries[0] as CatalogEntry, [])).toBe(0);
	});

	test("kind filter and limit", () => {
		expect(
			searchCatalog(index, "agent", { kinds: ["skill"] }).map(
				(item) => item.name
			)
		).toEqual(["Super Agent Skill"]);
		expect(searchCatalog(index, "agent", { limit: 2 })).toHaveLength(2);
	});

	test("news by title and source", () => {
		const withNews: CatalogIndex = {
			...index,
			news: [
				{
					date: "",
					id: "1",
					source: "Blog",
					title: "Agent SDK released",
					url: "https://example.com/1",
				},
				{
					date: "",
					id: "2",
					source: "Agent Weekly",
					title: "Roundup",
					url: "https://example.com/2",
				},
				{
					date: "",
					id: "3",
					source: "Blog",
					title: "Other",
					url: "https://example.com/3",
				},
			],
		};
		expect(searchNews(withNews, "agent").map((item) => item.id)).toEqual([
			"1",
			"2",
		]);
		expect(searchNews(withNews, "")).toEqual([]);
	});
});

describe("what stands in for a page that is not saved", () => {
	test("search, listings, news and entry pages", () => {
		expect(catalogViewFor("/search", "?q=%20agent%20")).toEqual({
			kind: "search",
			query: "agent",
		});
		expect(catalogViewFor("/search")).toEqual({ kind: "search", query: "" });
		expect(catalogViewFor("/tools/", "?category=x")).toMatchObject({
			kind: "listing",
			kinds: ["tool"],
		});
		expect(catalogViewFor("/mcp")).toMatchObject({ kinds: ["mcp"] });
		expect(catalogViewFor("/libraries")).toMatchObject({
			kinds: ["component-library", "component"],
		});
		expect(catalogViewFor("/news")).toEqual({ kind: "news" });
		expect(catalogViewFor("/tools/cursor")).toEqual({
			kind: "entry",
			path: "/tools/cursor",
		});
	});

	test("nothing for any other page", () => {
		for (const path of ["/", "/pricing", "/library", "/admin", "/toolsx"]) {
			expect(catalogViewFor(path)).toBeNull();
		}
	});

	test("an entry is found by the path of its page", () => {
		const index = indexOf([
			entry({ name: "Cursor" }),
			entry({ kind: "skill", name: "Cursor" }),
		]);
		expect(findEntryByPath(index, "/skills/cursor/")?.kind).toBe("skill");
		expect(findEntryByPath(index, "/Tools/Cursor")?.kind).toBe("tool");
		expect(findEntryByPath(index, "/tools/never")).toBeNull();
	});

	test("a listing shows the newest of its kinds", () => {
		const index = indexOf([
			entry({ name: "A" }),
			entry({ kind: "skill", name: "B" }),
			entry({ name: "C" }),
		]);
		expect(listByKinds(index, ["tool"], 1).map((item) => item.name)).toEqual([
			"A",
		]);
	});
});

describe("when the copy is fetched again", () => {
	const now = 1_800_000_000_000;
	const base = { now, online: true, saveData: false };

	test("when there is none, or it is a day old", () => {
		expect(shouldRefreshCatalog({ ...base, savedAt: null })).toBe(true);
		expect(
			shouldRefreshCatalog({ ...base, savedAt: now - CATALOG_REFRESH_MS })
		).toBe(true);
		expect(
			shouldRefreshCatalog({ ...base, savedAt: now - CATALOG_REFRESH_MS + 1 })
		).toBe(false);
	});

	test("never without a connection or on data saver", () => {
		expect(
			shouldRefreshCatalog({ ...base, online: false, savedAt: null })
		).toBe(false);
		expect(
			shouldRefreshCatalog({ ...base, saveData: true, savedAt: null })
		).toBe(false);
	});

	test("a time stamp from the future is not trusted", () => {
		expect(shouldRefreshCatalog({ ...base, savedAt: now + 5000 })).toBe(true);
	});
});
