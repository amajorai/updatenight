import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { ANON_QUOTAS } from "@updatenight/config";
import {
	accountSearch,
	budgets,
	componentEntry,
	consumeQuota,
	countsStartingWith,
	entry,
	find,
	findCalls,
	getUserTier,
	type LimitBody,
	providerCall,
	resetSearchFixtures,
	restoreSearchFixtures,
	type SearchAnswer,
	semanticSearch,
	stubs,
	visitorSearch,
} from "./search.fixtures.ts";

beforeEach(resetSearchFixtures);
afterEach(restoreSearchFixtures);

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
		stubs.resultEntries = [componentEntry];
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
		stubs.resultEntries = [
			entry,
			{ ...entry, _id: { toString: () => "entry-2" } },
		];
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
		stubs.embeddingCached = true;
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
		stubs.embeddingCached = true;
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

		stubs.embeddingCached = true;
		await visitorSearch("203.0.113.1", "first query");
		await visitorSearch("203.0.113.2", "first query");
		expect(budgets.globalCount("search")).toBe(1);

		stubs.embeddingCached = false;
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
		stubs.embeddingCached = true;

		expect((await visitorSearch()).status).toBe(200);
	});

	it("does not let a client pick its own limits", async () => {
		stubs.embeddingCached = true;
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
