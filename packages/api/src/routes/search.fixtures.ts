import { mock, setSystemTime } from "bun:test";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

// Shared stand-ins of the search route tests. Each search.*.test.ts file
// registers resetSearchFixtures and restoreSearchFixtures as its hooks.

export const entry = {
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
export const componentEntry = {
	...entry,
	_id: { toString: () => "component-1" },
	kind: "component",
	componentLibrarySlug: "shadcn-ui",
	componentSlug: "button",
	componentPreview: { type: "demo", demoId: "button" },
};
export type Row = Record<string, unknown>;
// Inputs of the stand-ins that a test may set. resetSearchFixtures puts them
// back before each test.
export const stubs = {
	// What the entry lookup of semantic mode returns.
	resultEntries: [entry] as Row[],
	// What the two lookups of keyword mode return.
	textRows: [] as Row[],
	prefixRows: [] as Row[],
	textFailure: undefined as Error | undefined,
	// Whether the query's embedding is in the cache. The stand-in follows the
	// contract of the real search: the hook runs only for an uncached query,
	// before any provider call.
	embeddingCached: false,
};
export const providerCall = mock(() => undefined);
async function workingSemanticSearch(
	_query: string,
	options: { beforeUncachedEmbedding?: () => Promise<void> | void }
) {
	if (!stubs.embeddingCached) {
		await options.beforeUncachedEmbedding?.();
		providerCall();
	}
	return [{ entryId: "entry-1", score: 0.91 }];
}
export const semanticSearch = mock(workingSemanticSearch);
export const getUserTier = mock(async () => "pro");
export const getOrCreatePersonalOrg = mock(async () => "org-1");
type Decision =
	| { allowed: true }
	| { allowed: false; reason: string; retryAfterSeconds: number };
export const consumeQuota = mock(
	async (): Promise<Decision> => ({ allowed: true })
);

interface FindCall {
	filter: Row;
	limit?: number;
	projection?: Row;
	sort?: Row;
}
export const findCalls: FindCall[] = [];
export const find = mock((filter: Row, projection?: Row) => {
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
				return stubs.textFailure
					? Promise.reject(stubs.textFailure)
					: Promise.resolve(stubs.textRows);
			}
			return Promise.resolve(
				"name" in filter ? stubs.prefixRows : stubs.resultEntries
			);
		},
	};
	return query;
});
export const hasEntryVectors = mock(() => Promise.resolve(true));
export const budgets = fakeBudgetDatabase();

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

export const { search } = await import("./search.ts");
const { resetSemanticSearchReady } = await import("../lib/search-mode.ts");
export const { KEYWORD_SEARCH_PER_MINUTE } = await import(
	"../lib/public-writes.ts"
);

export function authenticatedSearchApi(id = "user-1") {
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

export function accountSearch(body: Row = { q: "pixel art" }, id = "user-1") {
	return authenticatedSearchApi(id).request("/api/search", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

export function visitorSearch(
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

export interface LimitBody {
	error: string;
	reason: string;
	retryAfterSeconds: number;
}

export interface SearchAnswer {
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

export function restore(name: string, value: string | undefined) {
	if (value === undefined) {
		delete process.env[name];
	} else {
		process.env[name] = value;
	}
}

// Keyword mode as production runs it: no embedding provider key.
export function withoutProvider() {
	delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
}

export const countsStartingWith = (prefix: string) =>
	[...budgets.counts.keys()].filter((key) => key.startsWith(prefix));

export function resetSearchFixtures() {
	process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-embedding-key";
	process.env.POSTGRES_URL = "postgres://vectors.test/db";
	stubs.resultEntries = [entry];
	stubs.textRows = [];
	stubs.prefixRows = [];
	stubs.textFailure = undefined;
	findCalls.length = 0;
	stubs.embeddingCached = false;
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
}

export function restoreSearchFixtures() {
	restore("GOOGLE_GENERATIVE_AI_API_KEY", providerSettings.key);
	restore("POSTGRES_URL", providerSettings.postgres);
	setSystemTime();
}
