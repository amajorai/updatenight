import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
	spyOn,
} from "bun:test";
import { ANON_QUOTAS } from "@updatenight/config";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

const entry = {
	_id: { toString: () => "entry-1" },
	kind: "tool",
	slug: "pixel-editor",
	name: "Pixel Editor",
	tagline: "A tool for pixel art",
	categories: ["Design"],
	tags: ["pixel"],
	pricing: "free",
	status: "published",
	homepageUrl: "https://pixels.example",
};
const componentEntry = {
	...entry,
	_id: { toString: () => "component-1" },
	kind: "component",
	componentLibrarySlug: "shadcn-ui",
	componentSlug: "button",
	componentPreview: { type: "demo", demoId: "button" },
};
type Row = Record<string, unknown>;
// What the entry lookup of semantic mode returns.
let resultEntries: Row[] = [entry];
// What the two lookups of keyword mode return.
let textRows: Row[] = [];
let prefixRows: Row[] = [];
let textFailure: Error | undefined;
// Whether the query's embedding is in the cache. The stand-in follows the
// contract of the real search: the hook runs only for an uncached query,
// before any provider call.
let embeddingCached = false;
const providerCall = mock(() => undefined);
async function workingSemanticSearch(
	_query: string,
	options: { beforeUncachedEmbedding?: () => Promise<void> | void }
) {
	if (!embeddingCached) {
		await options.beforeUncachedEmbedding?.();
		providerCall();
	}
	return [{ entryId: "entry-1", score: 0.91 }];
}
const semanticSearch = mock(workingSemanticSearch);
const getUserTier = mock(async () => "pro");
const getOrCreatePersonalOrg = mock(async () => "org-1");
type Decision =
	| { allowed: true }
	| { allowed: false; reason: string; retryAfterSeconds: number };
const consumeQuota = mock(async (): Promise<Decision> => ({ allowed: true }));

interface FindCall {
	filter: Row;
	limit?: number;
	projection?: Row;
	sort?: Row;
}
let findCalls: FindCall[] = [];
const find = mock((filter: Row, projection?: Row) => {
	const call: FindCall = { filter, projection };
	findCalls.push(call);
	const query = {
		sort(value: Row) {
			call.sort = value;
			return query;
		},
		limit(value: number) {
			call.limit = value;
			return query;
		},
		lean() {
			if ("$text" in filter) {
				return textFailure
					? Promise.reject(textFailure)
					: Promise.resolve(textRows);
			}
			return Promise.resolve("name" in filter ? prefixRows : resultEntries);
		},
	};
	return query;
});
const hasEntryVectors = mock(() => Promise.resolve(true));
const budgets = fakeBudgetDatabase();

mock.module("../lib/quota.ts", () => ({
	consumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
}));
mock.module("@updatenight/ai", () => ({ semanticSearch }));
mock.module("@updatenight/db", () => ({
	connectMongo: budgets.connectMongo,
	Entry: { find },
	hasEntryVectors,
	View: budgets.View,
}));

const { search } = await import("./search.ts");
const { resetSemanticSearchReady } = await import("../lib/search-mode.ts");
const { KEYWORD_SEARCH_PER_MINUTE } = await import("../lib/public-writes.ts");

function authenticatedSearchApi(id = "user-1") {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", {
			id,
			email: "builder@example.com",
			name: "Builder",
		});
		await next();
	});
	app.route("/api/search", search);
	return app;
}

function accountSearch(body: Row = { q: "pixel art" }, id = "user-1") {
	return authenticatedSearchApi(id).request("/api/search", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

function visitorSearch(
	address = "203.0.113.7",
	q = "pixel art",
	more: Row = {}
) {
	return search.request("/", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"x-forwarded-for": address,
		},
		body: JSON.stringify({ q, ...more }),
	});
}

interface LimitBody {
	error: string;
	reason: string;
	retryAfterSeconds: number;
}

interface SearchAnswer {
	blurred: boolean;
	items: Row[];
	mode: string;
	query: string;
	total: number;
}

const providerSettings = {
	key: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
	postgres: process.env.POSTGRES_URL,
};

function restore(name: string, value: string | undefined) {
	if (value === undefined) {
		delete process.env[name];
	} else {
		process.env[name] = value;
	}
}

// Keyword mode as production runs it: no embedding provider key.
function withoutProvider() {
	delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
}

const countsStartingWith = (prefix: string) =>
	[...budgets.counts.keys()].filter((key) => key.startsWith(prefix));

beforeEach(() => {
	process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-embedding-key";
	process.env.POSTGRES_URL = "postgres://vectors.test/db";
	resultEntries = [entry];
	textRows = [];
	prefixRows = [];
	textFailure = undefined;
	findCalls = [];
	embeddingCached = false;
	budgets.reset();
	resetSemanticSearchReady();
	hasEntryVectors.mockClear();
	hasEntryVectors.mockImplementation(() => Promise.resolve(true));
	providerCall.mockClear();
	semanticSearch.mockClear();
	semanticSearch.mockImplementation(workingSemanticSearch);
	getUserTier.mockClear();
	getOrCreatePersonalOrg.mockClear();
	consumeQuota.mockClear();
	find.mockClear();
});

afterEach(() => {
	restore("GOOGLE_GENERATIVE_AI_API_KEY", providerSettings.key);
	restore("POSTGRES_URL", providerSettings.postgres);
	setSystemTime();
});

describe("semantic search response contract", () => {
	it("returns the ID and homepage URL needed by the CLI and extension", async () => {
		const response = await accountSearch({ q: "pixel art", limit: 10 });
		const data = (await response.json()) as SearchAnswer;

		expect(response.status).toBe(200);
		expect(data.items[0]).toMatchObject({
			_id: "entry-1",
			entryId: "entry-1",
			homepageUrl: "https://pixels.example",
		});
		expect(semanticSearch).toHaveBeenCalledWith("pixel art", {
			kind: undefined,
			limit: 10,
			beforeUncachedEmbedding: undefined,
		});
	});

	it("says that the answer is semantic and keeps the fields of old clients", async () => {
		const response = await accountSearch();
		const data = (await response.json()) as SearchAnswer;

		expect(Object.keys(data).sort()).toEqual([
			"blurred",
			"items",
			"mode",
			"query",
			"total",
		]);
		expect(data.mode).toBe("semantic");
		expect(data.blurred).toBe(false);
		expect(data.total).toBe(1);
		expect(data.query).toBe("pixel art");
		expect(data.items[0]?.score).toBe(0.91);
	});

	it("returns preview metadata and nested slugs for component results", async () => {
		resultEntries = [componentEntry];
		semanticSearch.mockResolvedValueOnce([
			{ entryId: "component-1", score: 0.91 },
		]);
		const response = await accountSearch({ q: "button" });
		const data = (await response.json()) as SearchAnswer;

		expect(response.status).toBe(200);
		expect(data.items[0]).toMatchObject({
			kind: "component",
			componentLibrarySlug: "shadcn-ui",
			componentSlug: "button",
			componentPreview: { type: "demo", demoId: "button" },
		});
	});

	it("only ever loads published entries", async () => {
		await visitorSearch();

		expect(find.mock.calls[0]?.[0]).toEqual({
			_id: { $in: ["entry-1"] },
			status: "published",
		});
	});

	it("leaves out a match that is not published", async () => {
		// The vector store still knows a draft and an archived entry. The
		// published filter of the lookup returns only the first one.
		semanticSearch.mockResolvedValueOnce([
			{ entryId: "draft-1", score: 0.99 },
			{ entryId: "entry-1", score: 0.91 },
			{ entryId: "archived-1", score: 0.9 },
		]);
		const response = await visitorSearch();
		const data = (await response.json()) as SearchAnswer;

		expect(findCalls[0]?.filter.status).toBe("published");
		expect(data.items.map((item) => item.entryId)).toEqual(["entry-1"]);
		expect(data.total).toBe(1);
	});

	it("keeps the kind filter and the limit when it loads the entries", async () => {
		resultEntries = [entry, { ...entry, _id: { toString: () => "entry-2" } }];
		semanticSearch.mockResolvedValueOnce([
			{ entryId: "entry-1", score: 0.91 },
			{ entryId: "entry-2", score: 0.9 },
		]);
		const response = await accountSearch({
			q: "pixel art",
			kind: "tool",
			limit: 1,
		});
		const data = (await response.json()) as SearchAnswer;

		expect(findCalls[0]?.filter).toEqual({
			_id: { $in: ["entry-1", "entry-2"] },
			kind: "tool",
			status: "published",
		});
		expect(data.items).toHaveLength(1);
	});

	it("rejects a result limit outside the supported range", async () => {
		const response = await accountSearch({ q: "pixel art", limit: 0 });

		expect(response.status).toBe(400);
		expect(getUserTier).not.toHaveBeenCalled();
		expect(semanticSearch).not.toHaveBeenCalled();
	});
});

describe("semantic search for visitors without an account", () => {
	it("serves a visitor without sign-in and without touching account quota", async () => {
		const response = await visitorSearch();
		const data = (await response.json()) as SearchAnswer;

		expect(response.status).toBe(200);
		expect(data.items).toHaveLength(1);
		expect(data.blurred).toBe(false);
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(getUserTier).not.toHaveBeenCalled();
	});

	it("stops one address at the hourly limit with a 429 and a reason", async () => {
		embeddingCached = true;
		for (let i = 0; i < ANON_QUOTAS.searchPerHourPerIp; i++) {
			expect((await visitorSearch()).status).toBe(200);
		}
		semanticSearch.mockClear();
		find.mockClear();

		const response = await visitorSearch();
		const body = (await response.json()) as LimitBody;

		expect(response.status).toBe(429);
		expect(body.reason).toBe("anonymous_limit");
		expect(typeof body.error).toBe("string");
		expect(body.retryAfterSeconds).toBeGreaterThan(0);
		expect(body.retryAfterSeconds).toBeLessThanOrEqual(3600);
		expect(response.headers.get("Retry-After")).toBe(
			String(body.retryAfterSeconds)
		);
		expect("blurred" in body).toBe(false);
		expect(semanticSearch).not.toHaveBeenCalled();
		// A reached semantic limit is not answered by keyword instead.
		expect(find).not.toHaveBeenCalled();
		// Another address is not affected.
		expect((await visitorSearch("198.51.100.20")).status).toBe(200);
	});

	it("holds racing requests of one address to the hourly limit", async () => {
		embeddingCached = true;
		const responses = await Promise.all(
			Array.from({ length: ANON_QUOTAS.searchPerHourPerIp + 25 }, () =>
				visitorSearch()
			)
		);

		expect(responses.filter((r) => r.status === 200)).toHaveLength(
			ANON_QUOTAS.searchPerHourPerIp
		);
		expect(responses.filter((r) => r.status === 429)).toHaveLength(25);
	});

	it("charges the shared budget for an uncached query only", async () => {
		await visitorSearch("203.0.113.1", "first query");
		expect(budgets.globalCount("search")).toBe(1);

		embeddingCached = true;
		await visitorSearch("203.0.113.1", "first query");
		await visitorSearch("203.0.113.2", "first query");
		expect(budgets.globalCount("search")).toBe(1);

		embeddingCached = false;
		await visitorSearch("203.0.113.3", "second query");
		expect(budgets.globalCount("search")).toBe(2);
		expect(providerCall).toHaveBeenCalledTimes(2);
	});

	it("stops uncached queries when the shared budget is used up, whatever the address", async () => {
		budgets.setGlobalCount("search", ANON_QUOTAS.uncachedEmbeddingsPerDay);

		const response = await visitorSearch("203.0.113.50", "never seen");
		const body = (await response.json()) as LimitBody;

		expect(response.status).toBe(429);
		expect(body.reason).toBe("global_budget");
		expect(body.retryAfterSeconds).toBeGreaterThan(0);
		expect(body.retryAfterSeconds).toBeLessThanOrEqual(86_400);
		expect(response.headers.get("Retry-After")).toBe(
			String(body.retryAfterSeconds)
		);
		expect(providerCall).not.toHaveBeenCalled();
		expect(find).not.toHaveBeenCalled();
		expect(budgets.globalCount("search")).toBe(
			ANON_QUOTAS.uncachedEmbeddingsPerDay
		);
	});

	it("still serves cached queries when the shared budget is used up", async () => {
		budgets.setGlobalCount("search", ANON_QUOTAS.uncachedEmbeddingsPerDay);
		embeddingCached = true;

		expect((await visitorSearch()).status).toBe(200);
	});

	it("does not let a client pick its own limits", async () => {
		embeddingCached = true;
		const response = await visitorSearch("203.0.113.9", "pixel art", {
			tier: "pro",
			priority: true,
			mode: "keyword",
		});
		const data = (await response.json()) as SearchAnswer;

		expect(response.status).toBe(200);
		// The mode is decided by the server, not by a field of the request.
		expect(data.mode).toBe("semantic");
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(
			budgets.counts.get(countsStartingWith("search:identity:")[0] ?? "")
		).toBe(1);
		expect(countsStartingWith("keyword-search:")).toEqual([]);
	});
});

describe("semantic search for accounts", () => {
	it("checks the plan limit and never the visitor budgets", async () => {
		const response = await accountSearch();

		expect(response.status).toBe(200);
		expect(consumeQuota).toHaveBeenCalledWith("org-1", "pro", "search");
		expect(budgets.counts.size).toBe(0);
	});

	it("answers 429 with the daily limit reason when the plan limit is reached", async () => {
		consumeQuota.mockResolvedValueOnce({
			allowed: false,
			reason: "daily_limit",
			retryAfterSeconds: 1234,
		});
		const response = await accountSearch();
		const body = (await response.json()) as LimitBody;

		expect(response.status).toBe(429);
		expect(body).toEqual({
			error: "Daily search limit of your plan reached.",
			reason: "daily_limit",
			retryAfterSeconds: 1234,
		});
		expect(response.headers.get("Retry-After")).toBe("1234");
		expect(semanticSearch).not.toHaveBeenCalled();
		// A reached plan limit is not answered by keyword instead.
		expect(find).not.toHaveBeenCalled();
	});

	it("is not stopped by a used up visitor budget", async () => {
		budgets.setGlobalCount("search", ANON_QUOTAS.uncachedEmbeddingsPerDay);
		const response = await accountSearch({ q: "never seen" });

		expect(response.status).toBe(200);
		expect(providerCall).toHaveBeenCalledTimes(1);
	});
});

describe("keyword search without an embedding provider", () => {
	beforeEach(() => {
		textRows = [{ ...entry, score: 12.5 }];
	});

	it("answers by keyword and charges nothing, for visitors and for accounts", async () => {
		for (const missing of ["GOOGLE_GENERATIVE_AI_API_KEY", "POSTGRES_URL"]) {
			process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-embedding-key";
			process.env.POSTGRES_URL = "postgres://vectors.test/db";
			delete process.env[missing];

			for (const response of [await visitorSearch(), await accountSearch()]) {
				const data = (await response.json()) as SearchAnswer;

				expect(response.status).toBe(200);
				expect(data.mode).toBe("keyword");
				expect(data.blurred).toBe(false);
				expect(data.total).toBe(1);
				expect(data.query).toBe("pixel art");
				expect(data.items[0]).toMatchObject({
					_id: "entry-1",
					entryId: "entry-1",
					score: 12.5,
					slug: "pixel-editor",
					homepageUrl: "https://pixels.example",
				});
				expect(JSON.stringify(data)).not.toContain("GOOGLE");
				expect(JSON.stringify(data)).not.toContain("POSTGRES");
			}
		}
		// No plan quota, no visitor search limit, no embedding budget.
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(getUserTier).not.toHaveBeenCalled();
		expect(countsStartingWith("search:")).toEqual([]);
		expect(semanticSearch).not.toHaveBeenCalled();
		expect(providerCall).not.toHaveBeenCalled();
		// The vector store is not even asked without a provider.
		expect(hasEntryVectors).not.toHaveBeenCalled();
	});

	it("treats a blank key as missing", async () => {
		process.env.GOOGLE_GENERATIVE_AI_API_KEY = "   ";
		const response = await visitorSearch();

		expect(response.status).toBe(200);
		expect(((await response.json()) as SearchAnswer).mode).toBe("keyword");
		expect(semanticSearch).not.toHaveBeenCalled();
	});

	it("returns the same item fields as semantic mode", async () => {
		const semantic = (await (await accountSearch()).json()) as SearchAnswer;
		withoutProvider();
		const keyword = (await (await accountSearch()).json()) as SearchAnswer;

		expect(Object.keys(keyword).sort()).toEqual(Object.keys(semantic).sort());
		expect(Object.keys(keyword.items[0] ?? {}).sort()).toEqual(
			Object.keys(semantic.items[0] ?? {}).sort()
		);
	});

	it("searches published entries by text score, with the kind and the limit", async () => {
		withoutProvider();
		await visitorSearch("203.0.113.7", "  Pixel   ART ", {
			kind: "skill",
			limit: 7,
		});

		expect(findCalls).toHaveLength(1);
		expect(findCalls[0]?.filter).toEqual({
			$text: { $search: "pixel art" },
			kind: "skill",
			status: "published",
		});
		expect(findCalls[0]?.sort).toEqual({
			score: { $meta: "textScore" },
			_id: 1,
		});
		expect(findCalls[0]?.projection?.score).toEqual({ $meta: "textScore" });
		expect(findCalls[0]?.limit).toBe(7);
	});

	it("never asks for an entry that is not published, in the text and in the name lookup", async () => {
		withoutProvider();
		textRows = [];
		await visitorSearch("203.0.113.7", "pixel");
		await accountSearch({ q: "pixel", kind: "tool" });

		expect(findCalls).toHaveLength(4);
		for (const call of findCalls) {
			expect(call.filter.status).toBe("published");
		}
	});

	it("does not load more fields than semantic mode", async () => {
		withoutProvider();
		textRows = [
			{
				...entry,
				score: 3,
				description: "internal",
				addedBy: "someone@example.com",
				source: { kind: "discord", ref: "123" },
			},
		];
		const response = await visitorSearch();
		const data = (await response.json()) as SearchAnswer;

		expect(data.items[0]).not.toHaveProperty("description");
		expect(data.items[0]).not.toHaveProperty("addedBy");
		expect(data.items[0]).not.toHaveProperty("source");
		expect(findCalls[0]?.projection).not.toHaveProperty("addedBy");
		expect(findCalls[0]?.projection).not.toHaveProperty("source");
	});

	it("falls back to a name match, escaped and capped, when the text index finds nothing", async () => {
		withoutProvider();
		textRows = [];
		prefixRows = [entry];
		const response = await visitorSearch("203.0.113.7", "Pix.*(", {
			limit: 5,
		});
		const data = (await response.json()) as SearchAnswer;

		expect(findCalls).toHaveLength(2);
		expect(findCalls[1]?.filter).toEqual({
			name: { $regex: "^Pix\\.\\*\\(", $options: "i" },
			status: "published",
		});
		expect(findCalls[1]?.limit).toBe(5);
		expect(data.mode).toBe("keyword");
		expect(data.items).toHaveLength(1);
		expect(data.items[0]?.score).toBe(0);
	});

	it("answers a query of pattern characters with an empty list and no lookup", async () => {
		withoutProvider();
		for (const q of [".*", "(", "^(a+)+$", "[", "\\"]) {
			const response = await visitorSearch("203.0.113.7", q);
			const data = (await response.json()) as SearchAnswer;

			expect(response.status).toBe(200);
			expect(data).toEqual({
				items: [],
				total: 0,
				query: q,
				mode: "keyword",
				blurred: false,
			});
		}
		expect(find).not.toHaveBeenCalled();
	});

	it("answers a query of stop words with an empty list, not an error", async () => {
		withoutProvider();
		for (const q of ["the", "to be or not to be", "   "]) {
			const response = await visitorSearch("203.0.113.7", q);
			const data = (await response.json()) as SearchAnswer;

			expect(response.status).toBe(200);
			expect(data.items).toEqual([]);
			expect(data.total).toBe(0);
			expect(data.mode).toBe("keyword");
		}
		expect(find).not.toHaveBeenCalled();
	});

	it("cuts a long query at 200 characters before it reaches the database", async () => {
		withoutProvider();
		textRows = [];
		await visitorSearch("203.0.113.7", "a1".repeat(250));

		expect(findCalls[0]?.filter.$text).toEqual({
			$search: "a1".repeat(100),
		});
		expect(findCalls[1]?.filter.name).toEqual({
			$regex: `^${"a1".repeat(100)}`,
			$options: "i",
		});
	});

	it("answers by name when the text index is being rebuilt", async () => {
		withoutProvider();
		const errorLog = spyOn(console, "error").mockImplementation(
			() => undefined
		);
		textFailure = new Error("text index required for $text query");
		prefixRows = [entry];
		const response = await visitorSearch("203.0.113.7", "pixel");
		const data = (await response.json()) as SearchAnswer;
		errorLog.mockRestore();

		expect(response.status).toBe(200);
		expect(data.items).toHaveLength(1);
		expect(data.mode).toBe("keyword");
	});

	it("rejects a query above the length limit and an unknown kind as before", async () => {
		withoutProvider();

		expect((await visitorSearch("203.0.113.7", "x".repeat(501))).status).toBe(
			400
		);
		expect((await visitorSearch("203.0.113.7", "")).status).toBe(400);
		expect(
			(await visitorSearch("203.0.113.7", "pixel", { kind: "user" })).status
		).toBe(400);
		expect(
			(await visitorSearch("203.0.113.7", "pixel", { limit: 51 })).status
		).toBe(400);
		expect(find).not.toHaveBeenCalled();
		expect(budgets.counts.size).toBe(0);
	});
});

describe("keyword search rate limit", () => {
	beforeEach(() => {
		withoutProvider();
		textRows = [{ ...entry, score: 1 }];
	});

	it("stops one address at the limit of the minute with a 429 and a reason", async () => {
		for (let i = 0; i < KEYWORD_SEARCH_PER_MINUTE; i++) {
			expect((await visitorSearch()).status).toBe(200);
		}
		find.mockClear();

		const response = await visitorSearch();
		const body = (await response.json()) as LimitBody;

		expect(KEYWORD_SEARCH_PER_MINUTE).toBe(120);
		expect(response.status).toBe(429);
		expect(body.reason).toBe("rate_limit");
		expect(typeof body.error).toBe("string");
		expect(body.retryAfterSeconds).toBeGreaterThan(0);
		expect(body.retryAfterSeconds).toBeLessThanOrEqual(60);
		expect(response.headers.get("Retry-After")).toBe(
			String(body.retryAfterSeconds)
		);
		expect(Object.keys(body).sort()).toEqual([
			"error",
			"reason",
			"retryAfterSeconds",
		]);
		// A refused request does not reach the entries.
		expect(find).not.toHaveBeenCalled();
		// Another address is not affected.
		expect((await visitorSearch("198.51.100.20")).status).toBe(200);
	});

	it("holds racing requests of one address to the limit", async () => {
		const responses = await Promise.all(
			Array.from({ length: KEYWORD_SEARCH_PER_MINUTE + 25 }, () =>
				visitorSearch()
			)
		);

		expect(responses.filter((r) => r.status === 200)).toHaveLength(
			KEYWORD_SEARCH_PER_MINUTE
		);
		expect(responses.filter((r) => r.status === 429)).toHaveLength(25);
	});

	it("opens again in the next minute", async () => {
		setSystemTime(new Date("2026-11-27T10:00:05Z"));
		for (let i = 0; i < KEYWORD_SEARCH_PER_MINUTE; i++) {
			await visitorSearch();
		}
		const refused = await visitorSearch();
		const body = (await refused.json()) as LimitBody;

		expect(refused.status).toBe(429);
		expect(body.retryAfterSeconds).toBeGreaterThan(45);
		expect(body.retryAfterSeconds).toBeLessThanOrEqual(55);

		setSystemTime(new Date("2026-11-27T10:01:00Z"));
		expect((await visitorSearch()).status).toBe(200);
	});

	it("counts an account by its user, not by the address it comes from", async () => {
		for (let i = 0; i < KEYWORD_SEARCH_PER_MINUTE; i++) {
			await accountSearch();
		}

		expect((await accountSearch()).status).toBe(429);
		// Another account and a visitor are not affected.
		expect((await accountSearch({ q: "pixel art" }, "user-2")).status).toBe(
			200
		);
		expect((await visitorSearch()).status).toBe(200);
		expect(consumeQuota).not.toHaveBeenCalled();
	});

	it("counts the stop word and the empty answers too", async () => {
		for (let i = 0; i < KEYWORD_SEARCH_PER_MINUTE; i++) {
			await visitorSearch("203.0.113.7", "the");
		}

		expect((await visitorSearch("203.0.113.7", "the")).status).toBe(429);
	});

	it("does not let a client pick its own limits", async () => {
		const response = await visitorSearch("203.0.113.9", "pixel art", {
			tier: "pro",
			priority: true,
			mode: "semantic",
		});
		const data = (await response.json()) as SearchAnswer;

		expect(response.status).toBe(200);
		expect(data.mode).toBe("keyword");
		expect(semanticSearch).not.toHaveBeenCalled();
		expect(
			budgets.counts.get(
				countsStartingWith("keyword-search:identity:")[0] ?? ""
			)
		).toBe(1);
	});
});

describe("keyword search when the vector store has no vectors", () => {
	beforeEach(() => {
		textRows = [{ ...entry, score: 2 }];
	});

	it("answers by keyword and charges nothing", async () => {
		hasEntryVectors.mockImplementation(() => Promise.resolve(false));
		const visitor = await visitorSearch();
		const account = await accountSearch();

		for (const response of [visitor, account]) {
			expect(response.status).toBe(200);
			expect(((await response.json()) as SearchAnswer).mode).toBe("keyword");
		}
		expect(semanticSearch).not.toHaveBeenCalled();
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(countsStartingWith("search:")).toEqual([]);
		// The store is asked once, not for each request.
		expect(hasEntryVectors).toHaveBeenCalledTimes(1);
	});

	it("answers by keyword when the vector store cannot be reached", async () => {
		const errorLog = spyOn(console, "error").mockImplementation(
			() => undefined
		);
		hasEntryVectors.mockImplementation(() =>
			Promise.reject(new Error("connect ECONNREFUSED"))
		);
		const response = await visitorSearch();
		errorLog.mockRestore();

		expect(response.status).toBe(200);
		expect(((await response.json()) as SearchAnswer).mode).toBe("keyword");
		expect(semanticSearch).not.toHaveBeenCalled();
	});
});

describe("keyword fallback when the semantic call fails", () => {
	beforeEach(() => {
		textRows = [{ ...entry, score: 4 }];
	});

	it("answers by keyword and logs the failure once, without the query", async () => {
		// Past the minute of any failure an earlier test logged.
		setSystemTime(new Date(Date.now() + 5 * 60_000));
		const errorLog = spyOn(console, "error").mockImplementation(
			() => undefined
		);
		semanticSearch.mockImplementation(() =>
			Promise.reject(
				new Error('provider rejected the input "my private project idea"')
			)
		);
		const responses = [
			await visitorSearch("203.0.113.7", "my private project idea"),
			await accountSearch({ q: "my private project idea" }),
			await visitorSearch("203.0.113.8", "my private project idea"),
		];
		const lines = errorLog.mock.calls.map((call) => call.join(" "));
		errorLog.mockRestore();

		for (const response of responses) {
			const data = (await response.json()) as SearchAnswer;

			expect(response.status).toBe(200);
			expect(data.mode).toBe("keyword");
			expect(data.items).toHaveLength(1);
			expect(data.blurred).toBe(false);
		}
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("semantic search failed");
		expect(lines.join("\n").toLowerCase()).not.toContain("private");
	});

	it("returns only published entries in the fallback", async () => {
		semanticSearch.mockImplementation(() =>
			Promise.reject(new Error("provider is down"))
		);
		await visitorSearch("203.0.113.7", "pixel", { kind: "tool" });

		expect(findCalls).toHaveLength(1);
		expect(findCalls[0]?.filter).toEqual({
			$text: { $search: "pixel" },
			kind: "tool",
			status: "published",
		});
	});

	it("keeps the semantic limits in front of the fallback", async () => {
		semanticSearch.mockImplementation(() =>
			Promise.reject(new Error("provider is down"))
		);
		for (let i = 0; i < ANON_QUOTAS.searchPerHourPerIp; i++) {
			expect((await visitorSearch()).status).toBe(200);
		}
		find.mockClear();

		const response = await visitorSearch();

		expect(response.status).toBe(429);
		expect(((await response.json()) as LimitBody).reason).toBe(
			"anonymous_limit"
		);
		expect(find).not.toHaveBeenCalled();
		// The fallback is admitted by the semantic limit, not by a second one.
		expect(countsStartingWith("keyword-search:")).toEqual([]);
	});

	it("still answers 429, not keyword results, when the visitor budget is used up", async () => {
		budgets.setGlobalCount("search", ANON_QUOTAS.uncachedEmbeddingsPerDay);
		const response = await visitorSearch("203.0.113.50", "never seen");

		expect(response.status).toBe(429);
		expect(((await response.json()) as LimitBody).reason).toBe("global_budget");
		expect(find).not.toHaveBeenCalled();
	});
});

describe("search origin check behind a TLS proxy", () => {
	const previousApiUrl = process.env.BETTER_AUTH_URL;

	beforeEach(() => {
		process.env.BETTER_AUTH_URL = "https://api.updatenight.test";
	});

	afterEach(() => {
		restore("BETTER_AUTH_URL", previousApiUrl);
	});

	function cookieSearch(origin?: string): Response | Promise<Response> {
		const headers = new Headers({
			"Content-Type": "application/json",
			cookie: "session=x",
		});
		if (origin !== undefined) {
			headers.set("origin", origin);
		}
		// Bun reports plain http for the request URL behind the proxy. This is
		// the shape of the server-side search fetch of the web app.
		return authenticatedSearchApi().request(
			"http://api.updatenight.test/api/search",
			{ method: "POST", headers, body: JSON.stringify({ q: "pixel art" }) }
		);
	}

	it("accepts the public https API origin", async () => {
		const response = await cookieSearch("https://api.updatenight.test");
		const data = (await response.json()) as { items?: unknown[] };

		expect(response.status).toBe(200);
		expect(data.items).toHaveLength(1);
	});

	it("refuses look-alike, opaque and missing origins before any quota work", async () => {
		for (const origin of [
			"https://api.updatenight.test.evil.test",
			"https://evil.test/?https://api.updatenight.test",
			"null",
			undefined,
		]) {
			const response = await cookieSearch(origin);
			expect(response.status).toBe(403);
		}
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(semanticSearch).not.toHaveBeenCalled();
	});

	it("refuses a visitor with a cookie from an untrusted origin before any budget is spent", async () => {
		const response = await search.request("http://api.updatenight.test/", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				cookie: "anything=1",
				origin: "https://evil.test",
			},
			body: JSON.stringify({ q: "pixel art" }),
		});

		expect(response.status).toBe(403);
		expect(budgets.counts.size).toBe(0);
	});

	it("refuses an untrusted origin in keyword mode too, before any lookup", async () => {
		withoutProvider();
		textRows = [{ ...entry, score: 1 }];
		for (const origin of ["https://evil.test", "null", undefined]) {
			const response = await cookieSearch(origin);

			expect(response.status).toBe(403);
			expect(await response.json()).toEqual({ error: "Forbidden origin" });
		}
		expect(find).not.toHaveBeenCalled();
		expect(hasEntryVectors).not.toHaveBeenCalled();
		expect(budgets.counts.size).toBe(0);
	});
});
