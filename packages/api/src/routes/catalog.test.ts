import { beforeEach, describe, expect, it, mock } from "bun:test";

type Doc = Record<string, unknown>;

interface QueryCall {
	filter: Doc;
	limit?: number;
	model: string;
	select?: string;
	sort?: Doc;
}

let entryDocs: Doc[] = [];
let newsDocs: Doc[] = [];
let calls: QueryCall[] = [];

function query(model: string, docs: () => Doc[], filter: Doc) {
	const call: QueryCall = { filter, model };
	calls.push(call);
	const chain = {
		lean() {
			return Promise.resolve(docs());
		},
		limit(value: number) {
			call.limit = value;
			return chain;
		},
		select(value: string) {
			call.select = value;
			return chain;
		},
		sort(value: Doc) {
			call.sort = value;
			return chain;
		},
	};
	return chain;
}

mock.module("@updatenight/db", () => ({
	Entry: { find: (filter: Doc) => query("Entry", () => entryDocs, filter) },
	News: { find: (filter: Doc) => query("News", () => newsDocs, filter) },
}));

const {
	buildOfflineIndex,
	catalog,
	compactEntry,
	compactNews,
	OFFLINE_INDEX_CACHE_CONTROL,
	OFFLINE_INDEX_MAX_CHARS,
	OFFLINE_INDEX_MAX_ENTRIES,
	OFFLINE_INDEX_MAX_NEWS,
	OFFLINE_INDEX_VERSION,
} = await import("./catalog.ts");

const ENTRY_KEYS = [
	"categories",
	"id",
	"kind",
	"name",
	"pricing",
	"slug",
	"tagline",
	"tags",
];
const NEWS_KEYS = ["date", "id", "source", "title", "url"];
const GENERATED_AT_PATTERN = /"generatedAt":"[^"]*"/;

function entryDoc(extra: Doc = {}): Doc {
	return {
		_id: "64b000000000000000000001",
		categories: ["Agents"],
		kind: "tool",
		name: "Agent Kit",
		pricing: "free",
		slug: "agent-kit",
		tagline: "Build agents",
		tags: ["agents"],
		...extra,
	};
}

function newsDoc(extra: Doc = {}): Doc {
	return {
		_id: "64b0000000000000000000aa",
		postedAt: new Date("2026-11-28T10:00:00.000Z"),
		sourceName: "Example",
		sourceUrl: "https://example.com/a",
		title: "A release",
		...extra,
	};
}

beforeEach(() => {
	entryDocs = [entryDoc()];
	newsDocs = [newsDoc()];
	calls = [];
});

describe("compact entry", () => {
	it("copies the public fields and nothing else", () => {
		const entry = compactEntry(
			entryDoc({
				body: { overview: "long text" },
				description: "long text",
				discountCode: "SECRET10",
				homepageUrl: "https://example.com",
				source: { kind: "telegram", ref: "chat-1" },
				submittedBy: "user-1",
			})
		);
		expect(Object.keys(entry ?? {}).sort()).toEqual(ENTRY_KEYS);
		expect(entry).toEqual({
			categories: ["Agents"],
			id: "64b000000000000000000001",
			kind: "tool",
			name: "Agent Kit",
			pricing: "free",
			slug: "agent-kit",
			tagline: "Build agents",
			tags: ["agents"],
		});
	});

	it("reads an ObjectId like value as its text", () => {
		const id = { toString: () => "64b000000000000000000002" };
		expect(compactEntry(entryDoc({ _id: id }))?.id).toBe(
			"64b000000000000000000002"
		);
	});

	it("leaves out what can not be shown", () => {
		for (const extra of [
			{ kind: "draft-kind" },
			{ slug: "" },
			{ name: undefined },
			{ _id: undefined },
			// A component needs the slug of its library and its own.
			{ kind: "component" },
			{ componentLibrarySlug: "ui", kind: "component" },
		]) {
			expect(compactEntry(entryDoc(extra))).toBeNull();
		}
	});

	it("a component carries both slugs", () => {
		const entry = compactEntry(
			entryDoc({
				componentLibrarySlug: "aceternity",
				componentSlug: "bento-grid",
				kind: "component",
			})
		);
		expect(entry?.librarySlug).toBe("aceternity");
		expect(entry?.componentSlug).toBe("bento-grid");
	});

	it("cuts long values and long lists", () => {
		const entry = compactEntry(
			entryDoc({
				categories: Array.from({ length: 30 }, (_, i) => `c${i}`),
				name: "n".repeat(500),
				pricing: undefined,
				tagline: "t".repeat(500),
				tags: [
					"a",
					"a",
					5,
					"b",
					...Array.from({ length: 30 }, (_, i) => `t${i}`),
				],
			})
		);
		expect(entry?.name).toHaveLength(120);
		expect(entry?.tagline).toHaveLength(200);
		expect(entry?.categories).toHaveLength(6);
		expect(entry?.tags).toHaveLength(10);
		expect(entry?.tags.slice(0, 2)).toEqual(["a", "b"]);
		expect(entry?.pricing).toBe("unknown");
	});
});

describe("compact news", () => {
	it("copies title, link, source and date", () => {
		const item = compactNews(
			newsDoc({ summary: "long text", whyItMatters: "long text" })
		);
		expect(Object.keys(item ?? {}).sort()).toEqual(NEWS_KEYS);
		expect(item).toEqual({
			date: "2026-11-28T10:00:00.000Z",
			id: "64b0000000000000000000aa",
			source: "Example",
			title: "A release",
			url: "https://example.com/a",
		});
	});

	it("only web links", () => {
		for (const sourceUrl of [
			"javascript:alert(1)",
			"data:text/html,x",
			"",
			5,
		]) {
			expect(compactNews(newsDoc({ sourceUrl }))).toBeNull();
		}
		expect(compactNews(newsDoc({ postedAt: "not a date" }))?.date).toBe("");
	});
});

describe("size limits", () => {
	it("stops at the limit of characters and says so", () => {
		const docs = Array.from({ length: 50 }, (_, i) =>
			entryDoc({ _id: `id-${i}`, slug: `slug-${i}` })
		);
		const index = buildOfflineIndex(docs, [newsDoc()], 0, 1500);
		expect(index.truncated).toBe(true);
		expect(index.entries.length).toBeGreaterThan(0);
		expect(index.entries.length).toBeLessThan(50);
		expect(JSON.stringify(index).length).toBeLessThanOrEqual(1500);
	});

	it("keeps the news when the entries fill the answer", () => {
		const docs = Array.from({ length: 50 }, (_, i) =>
			entryDoc({ _id: `id-${i}`, slug: `slug-${i}` })
		);
		const index = buildOfflineIndex(docs, [newsDoc()], 0, 1500);
		expect(index.truncated).toBe(true);
		expect(index.news).toHaveLength(1);
		expect(index.entries.length).toBeGreaterThan(0);
	});

	it("stops at the number of entries and of news items", () => {
		const entries = Array.from(
			{ length: OFFLINE_INDEX_MAX_ENTRIES + 1 },
			(_, i) => ({ _id: `e${i}`, kind: "tool", name: "N", slug: `s${i}` })
		);
		const news = Array.from({ length: OFFLINE_INDEX_MAX_NEWS + 5 }, (_, i) =>
			newsDoc({ _id: `n${i}` })
		);
		const index = buildOfflineIndex(entries, news, 0);
		expect(index.entries).toHaveLength(OFFLINE_INDEX_MAX_ENTRIES);
		expect(index.news).toHaveLength(OFFLINE_INDEX_MAX_NEWS);
		expect(index.truncated).toBe(true);
		expect(JSON.stringify(index).length).toBeLessThanOrEqual(
			OFFLINE_INDEX_MAX_CHARS
		);
	});

	it("is not marked as cut when everything fits", () => {
		const index = buildOfflineIndex([entryDoc()], [newsDoc()], 0);
		expect(index.truncated).toBe(false);
		expect(index.version).toBe(OFFLINE_INDEX_VERSION);
		expect(index.generatedAt).toBe("1970-01-01T00:00:00.000Z");
	});
});

describe("GET /offline-index", () => {
	it("answers with published entries and news only, public fields only", async () => {
		entryDocs = [entryDoc({ description: "long", submittedBy: "user-1" })];
		const response = await catalog.request("/offline-index");
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			entries: Doc[];
			news: Doc[];
			version: number;
		};
		expect(body.version).toBe(OFFLINE_INDEX_VERSION);
		expect(Object.keys(body.entries[0] ?? {}).sort()).toEqual(ENTRY_KEYS);
		expect(Object.keys(body.news[0] ?? {}).sort()).toEqual(NEWS_KEYS);

		const entryCall = calls.find((call) => call.model === "Entry");
		const newsCall = calls.find((call) => call.model === "News");
		expect(entryCall?.filter).toEqual({ status: "published" });
		expect(newsCall?.filter).toEqual({ status: "published" });
		expect(entryCall?.limit).toBe(OFFLINE_INDEX_MAX_ENTRIES + 1);
		expect(newsCall?.limit).toBe(OFFLINE_INDEX_MAX_NEWS);
		expect(newsCall?.sort).toEqual({ postedAt: -1 });
		// Nothing but the listed fields is read from the database.
		for (const field of `${entryCall?.select} ${newsCall?.select}`.split(" ")) {
			expect([
				"kind",
				"slug",
				"name",
				"tagline",
				"categories",
				"tags",
				"pricing",
				"componentLibrarySlug",
				"componentSlug",
				"title",
				"sourceUrl",
				"sourceName",
				"postedAt",
			]).toContain(field);
		}
	});

	it("may be cached by everybody and sets no cookie", async () => {
		const response = await catalog.request("/offline-index");
		expect(response.headers.get("cache-control")).toBe(
			OFFLINE_INDEX_CACHE_CONTROL
		);
		expect(OFFLINE_INDEX_CACHE_CONTROL).toContain("public");
		expect(response.headers.get("set-cookie")).toBeNull();
	});

	it("is the same answer with and without a session cookie", async () => {
		const strip = (text: string) =>
			text.replace(GENERATED_AT_PATTERN, '"generatedAt":""');
		const plain = await catalog.request("/offline-index");
		const withCookie = await catalog.request("/offline-index", {
			headers: {
				authorization: "Bearer some-token",
				cookie: "better-auth.session_token=abc",
			},
		});
		expect(strip(await withCookie.text())).toBe(strip(await plain.text()));
	});

	it("has no other route and takes no other method", async () => {
		expect((await catalog.request("/")).status).toBe(404);
		expect(
			(await catalog.request("/offline-index", { method: "POST" })).status
		).toBe(404);
	});
});
