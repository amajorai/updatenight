import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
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
let resultEntries: Record<string, unknown>[] = [entry];
// Whether the query's embedding is in the cache. The stand-in follows the
// contract of the real search: the hook runs only for an uncached query,
// before any provider call.
let embeddingCached = false;
const providerCall = mock(() => undefined);
const semanticSearch = mock(
	async (
		_query: string,
		options: { beforeUncachedEmbedding?: () => Promise<void> | void }
	) => {
		if (!embeddingCached) {
			await options.beforeUncachedEmbedding?.();
			providerCall();
		}
		return [{ entryId: "entry-1", score: 0.91 }];
	}
);
const getUserTier = mock(async () => "pro");
const getOrCreatePersonalOrg = mock(async () => "org-1");
type Decision =
	| { allowed: true }
	| { allowed: false; reason: string; retryAfterSeconds: number };
const consumeQuota = mock(async (): Promise<Decision> => ({ allowed: true }));
const find = mock((_filter: Record<string, unknown>) => ({
	lean: async () => resultEntries,
}));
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
	View: budgets.View,
}));

const { search } = await import("./search.ts");

function authenticatedSearchApi() {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", {
			id: "user-1",
			email: "builder@example.com",
			name: "Builder",
		});
		await next();
	});
	app.route("/api/search", search);
	return app;
}

function visitorSearch(address = "203.0.113.7", q = "pixel art") {
	return search.request("/", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"x-forwarded-for": address,
		},
		body: JSON.stringify({ q }),
	});
}

interface LimitBody {
	error: string;
	reason: string;
	retryAfterSeconds: number;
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

beforeEach(() => {
	process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-embedding-key";
	process.env.POSTGRES_URL = "postgres://vectors.test/db";
	resultEntries = [entry];
	embeddingCached = false;
	budgets.reset();
	providerCall.mockClear();
	semanticSearch.mockClear();
	getUserTier.mockClear();
	getOrCreatePersonalOrg.mockClear();
	consumeQuota.mockClear();
	find.mockClear();
});

afterEach(() => {
	restore("GOOGLE_GENERATIVE_AI_API_KEY", providerSettings.key);
	restore("POSTGRES_URL", providerSettings.postgres);
});

describe("semantic search response contract", () => {
	it("returns the ID and homepage URL needed by the CLI and extension", async () => {
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art", limit: 10 }),
		});
		const data = (await response.json()) as {
			items: Record<string, unknown>[];
		};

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

	it("returns preview metadata and nested slugs for component results", async () => {
		resultEntries = [componentEntry];
		semanticSearch.mockResolvedValueOnce([
			{ entryId: "component-1", score: 0.91 },
		]);
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "button" }),
		});
		const data = (await response.json()) as {
			items: Record<string, unknown>[];
		};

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

	it("rejects a result limit outside the supported range", async () => {
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art", limit: 0 }),
		});

		expect(response.status).toBe(400);
		expect(getUserTier).not.toHaveBeenCalled();
		expect(semanticSearch).not.toHaveBeenCalled();
	});
});

describe("semantic search for visitors without an account", () => {
	it("serves a visitor without sign-in and without touching account quota", async () => {
		const response = await visitorSearch();
		const data = (await response.json()) as {
			blurred: boolean;
			items: Record<string, unknown>[];
		};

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
		const response = await search.request("/", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-forwarded-for": "203.0.113.9",
			},
			body: JSON.stringify({ q: "pixel art", tier: "pro", priority: true }),
		});

		expect(response.status).toBe(200);
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(
			budgets.counts.get(
				[...budgets.counts.keys()].find((key) =>
					key.startsWith("search:identity:")
				) ?? ""
			)
		).toBe(1);
	});
});

describe("semantic search for accounts", () => {
	it("checks the plan limit and never the visitor budgets", async () => {
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art" }),
		});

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
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "pixel art" }),
		});
		const body = (await response.json()) as LimitBody;

		expect(response.status).toBe(429);
		expect(body).toEqual({
			error: "Daily search limit of your plan reached.",
			reason: "daily_limit",
			retryAfterSeconds: 1234,
		});
		expect(response.headers.get("Retry-After")).toBe("1234");
		expect(semanticSearch).not.toHaveBeenCalled();
	});

	it("is not stopped by a used up visitor budget", async () => {
		budgets.setGlobalCount("search", ANON_QUOTAS.uncachedEmbeddingsPerDay);
		const response = await authenticatedSearchApi().request("/api/search", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ q: "never seen" }),
		});

		expect(response.status).toBe(200);
		expect(providerCall).toHaveBeenCalledTimes(1);
	});
});

describe("semantic search without an embedding provider", () => {
	it("answers 503 and charges nothing, for visitors and for accounts", async () => {
		for (const missing of ["GOOGLE_GENERATIVE_AI_API_KEY", "POSTGRES_URL"]) {
			process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-embedding-key";
			process.env.POSTGRES_URL = "postgres://vectors.test/db";
			delete process.env[missing];

			const visitor = await visitorSearch();
			const account = await authenticatedSearchApi().request("/api/search", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ q: "pixel art" }),
			});

			for (const response of [visitor, account]) {
				expect(response.status).toBe(503);
				const body = (await response.json()) as Record<string, unknown>;
				expect(body.reason).toBe("semantic_search_unavailable");
				expect(typeof body.error).toBe("string");
				expect(JSON.stringify(body)).not.toContain("GOOGLE");
				expect(JSON.stringify(body)).not.toContain("POSTGRES");
			}
		}
		expect(consumeQuota).not.toHaveBeenCalled();
		expect(budgets.counts.size).toBe(0);
		expect(semanticSearch).not.toHaveBeenCalled();
	});

	it("treats a blank key as missing", async () => {
		process.env.GOOGLE_GENERATIVE_AI_API_KEY = "   ";

		expect((await visitorSearch()).status).toBe(503);
	});
});

describe("semantic search origin check behind a TLS proxy", () => {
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
});
