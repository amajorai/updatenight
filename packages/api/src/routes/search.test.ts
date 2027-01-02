import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { ANON_QUOTAS } from "@updatenight/config";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import {
	expectAllPass,
	expectLimitAnswer,
	expectRaceHeldToLimit,
	holdClock,
	type LimitBody,
} from "../../test-fixtures/rate-limits.ts";
import { ENTRIES_WITH_PAGE } from "../lib/open-components.ts";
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
	providerCall,
	type Row,
	resetSearchFixtures,
	restoreSearchFixtures,
	type SearchAnswer,
	semanticSearch,
	stubs,
	visitorSearch,
	withoutProvider,
} from "./search.fixtures.ts";

/** The typed name, in any case, and nothing around it. */
const APACHE_KAFKA = /^apache KAFKA$/i;

holdClock();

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
			// More than the answer holds: removed entries take no place in it.
			limit: 30,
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
			...ENTRIES_WITH_PAGE,
		});
	});

	it("asks for no component without a page, in both modes", async () => {
		await visitorSearch("203.0.113.7", "islandcn", { kind: "component" });
		withoutProvider();
		await visitorSearch("203.0.113.7", "islandcn");

		expect(findCalls.length).toBeGreaterThan(2);
		for (const call of findCalls) {
			expect(call.filter.$nor).toEqual([
				{ componentLibrarySlug: { $in: [null, ""] }, kind: "component" },
				{ componentSlug: { $in: [null, ""] }, kind: "component" },
			]);
		}
	});

	it("takes null as no kind, as older local MCP servers send it", async () => {
		const response = await accountSearch({ kind: null, q: "pixel art" });

		expect(response.status).toBe(200);
		expect(semanticSearch.mock.calls[0]?.[1]).toMatchObject({
			kind: undefined,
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

	it("fills the places of removed entries with matches further down", async () => {
		const live = [1, 2].map((n) => ({
			...entry,
			_id: { toString: () => `live-${n}` },
		}));
		stubs.resultEntries = live;
		semanticSearch.mockResolvedValueOnce([
			{ entryId: "archived-1", score: 0.99 },
			{ entryId: "archived-2", score: 0.98 },
			{ entryId: "live-1", score: 0.9 },
			{ entryId: "live-2", score: 0.8 },
		]);
		const response = await accountSearch({ q: "pixel art", limit: 2 });
		const data = (await response.json()) as SearchAnswer;

		expect(data.items.map((item) => item.entryId)).toEqual([
			"live-1",
			"live-2",
		]);
		expect(semanticSearch).toHaveBeenCalledTimes(1);
	});

	it("asks the index once more when removed entries took nearly all places", async () => {
		const removed = [1, 2, 3].map((n) => ({
			entryId: `archived-${n}`,
			score: 0.99,
		}));
		semanticSearch.mockResolvedValueOnce(removed);
		semanticSearch.mockResolvedValueOnce([
			...removed,
			{ entryId: "entry-1", score: 0.7 },
		]);
		stubs.resultEntries = [];
		find.mockImplementationOnce(() => fakeQuery([] as Row[]));
		find.mockImplementationOnce(() => fakeQuery([] as Row[]));
		find.mockImplementationOnce(() => fakeQuery([entry] as Row[]));
		const response = await accountSearch({ q: "pixel art", limit: 1 });
		const data = (await response.json()) as SearchAnswer;

		expect(semanticSearch.mock.calls.map(([, options]) => options)).toEqual([
			expect.objectContaining({ limit: 3 }),
			expect.objectContaining({ limit: 15 }),
		]);
		expect(data.items).toEqual([
			expect.objectContaining({ entryId: "entry-1", score: 0.7 }),
		]);
	});

	it("rejects a result limit outside the supported range", async () => {
		const response = await accountSearch({ q: "pixel art", limit: 0 });

		expect(response.status).toBe(400);
		expect(getUserTier).not.toHaveBeenCalled();
		expect(semanticSearch).not.toHaveBeenCalled();
	});
});

describe("an entry with exactly the searched name", () => {
	const named = {
		...entry,
		_id: { toString: () => "kafka" },
		name: "Apache Kafka",
	};

	it("comes first although the index does not know it", async () => {
		stubs.textRows = [named];
		const response = await visitorSearch("203.0.113.7", " apache  KAFKA ", {
			kind: "tool",
		});
		const data = (await response.json()) as SearchAnswer;

		expect(data.mode).toBe("semantic");
		expect(data.items.map((item) => item.entryId)).toEqual([
			"kafka",
			"entry-1",
		]);
		const lookup = findCalls.find((call) => "$text" in call.filter);
		expect(lookup?.filter).toEqual({
			$text: { $search: "apache kafka" },
			kind: "tool",
			name: APACHE_KAFKA,
			status: "published",
		});
		expect(lookup?.limit).toBe(24);
	});

	it("is found when the index finds nothing at all", async () => {
		stubs.textRows = [named];
		semanticSearch.mockResolvedValueOnce([]);
		const data = (await (
			await visitorSearch("203.0.113.7", "Apache Kafka")
		).json()) as SearchAnswer;

		expect(data.items.map((item) => item.entryId)).toEqual(["kafka"]);
	});

	it("is listed once when the index knows it too, within the limit", async () => {
		stubs.textRows = [named];
		stubs.resultEntries = [entry, named];
		semanticSearch.mockResolvedValueOnce([
			{ entryId: "entry-1", score: 0.95 },
			{ entryId: "kafka", score: 0.9 },
		]);
		const both = (await (
			await accountSearch({ q: "Apache Kafka", limit: 2 })
		).json()) as SearchAnswer;
		expect(both.items.map((item) => item.entryId)).toEqual([
			"kafka",
			"entry-1",
		]);

		const one = (await (
			await accountSearch({ q: "Apache Kafka", limit: 1 })
		).json()) as SearchAnswer;
		expect(one.items.map((item) => item.entryId)).toEqual(["kafka"]);
	});

	it("is left out when its lookup fails, and the search still answers", async () => {
		stubs.textFailure = new Error("text index required");
		const { result, lines } = await withLoggedErrors(() =>
			visitorSearch("203.0.113.7", "Apache Kafka")
		);
		const data = (await result.json()) as SearchAnswer;

		expect(result.status).toBe(200);
		expect(data.items.map((item) => item.entryId)).toEqual(["entry-1"]);
		expect(lines).toHaveLength(1);
		expect(lines[0]).not.toContain("Kafka");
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
		await expectAllPass(ANON_QUOTAS.searchPerHourPerIp, () => visitorSearch());
		semanticSearch.mockClear();
		find.mockClear();

		const body = await expectLimitAnswer(
			await visitorSearch(),
			"anonymous_limit",
			3600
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
		await expectRaceHeldToLimit(ANON_QUOTAS.searchPerHourPerIp, () =>
			visitorSearch()
		);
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

		await expectLimitAnswer(
			await visitorSearch("203.0.113.50", "never seen"),
			"global_budget",
			86_400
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
			error:
				"Daily search limit of your plan reached. You can search again within 24 hours.",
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
