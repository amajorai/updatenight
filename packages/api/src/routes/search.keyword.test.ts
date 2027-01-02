import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import {
	expectAllPass,
	expectLimitAnswer,
	expectRaceHeldToLimit,
	type LimitBody,
	sendInTurn,
} from "../../test-fixtures/rate-limits.ts";
import { ENTRIES_WITH_PAGE } from "../lib/open-components.ts";
import {
	accountSearch,
	budgets,
	consumeQuota,
	countsStartingWith,
	entry,
	find,
	findCalls,
	getUserTier,
	hasEntryVectors,
	KEYWORD_SEARCH_PER_MINUTE,
	providerCall,
	resetSearchFixtures,
	restoreSearchFixtures,
	type SearchAnswer,
	semanticSearch,
	stubs,
	visitorSearch,
	withoutProvider,
} from "./search.fixtures.ts";

beforeEach(resetSearchFixtures);
afterEach(restoreSearchFixtures);

describe("keyword search without an embedding provider", () => {
	beforeEach(() => {
		stubs.textRows = [{ ...entry, score: 12.5 }];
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

		// One lookup by score, one for the entry with exactly this name.
		expect(findCalls).toHaveLength(2);
		const byScore = {
			$text: { $search: "pixel art" },
			kind: "skill",
			status: "published",
		};
		expect(findCalls[0]?.filter).toEqual(byScore);
		expect(findCalls[1]?.filter).toEqual({
			...byScore,
			name: expect.any(RegExp),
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
		stubs.textRows = [];
		await visitorSearch("203.0.113.7", "pixel");
		await accountSearch({ q: "pixel", kind: "tool" });

		expect(findCalls).toHaveLength(6);
		for (const call of findCalls) {
			expect(call.filter.status).toBe("published");
		}
	});

	it("does not load more fields than semantic mode", async () => {
		withoutProvider();
		stubs.textRows = [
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

	it("reads and answers the entry's own logo, for its card", async () => {
		withoutProvider();
		const logo = "https://cdn.example.com/pixel-logo.png";
		stubs.textRows = [{ ...entry, score: 3, logo }];
		const response = await visitorSearch();
		const data = (await response.json()) as SearchAnswer;

		expect(findCalls[0]?.projection?.logo).toBe(1);
		expect(data.items[0]).toMatchObject({ logo });
	});

	it("falls back to a name match, escaped and capped, when the text index finds nothing", async () => {
		withoutProvider();
		stubs.textRows = [];
		stubs.prefixRows = [entry];
		const response = await visitorSearch("203.0.113.7", "Pix.*(", {
			limit: 5,
		});
		const data = (await response.json()) as SearchAnswer;

		expect(findCalls).toHaveLength(3);
		expect(findCalls[2]?.filter).toEqual({
			name: { $regex: "^Pix\\.\\*\\(", $options: "i" },
			status: "published",
			...ENTRIES_WITH_PAGE,
		});
		expect(findCalls[2]?.limit).toBe(5);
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
		stubs.textRows = [];
		await visitorSearch("203.0.113.7", "a1".repeat(250));

		expect(findCalls[0]?.filter.$text).toEqual({
			$search: "a1".repeat(100),
		});
		expect(findCalls[2]?.filter.name).toEqual({
			$regex: `^${"a1".repeat(100)}`,
			$options: "i",
		});
	});

	it("answers by name when the text index is being rebuilt", async () => {
		withoutProvider();
		stubs.textFailure = new Error("text index required for $text query");
		stubs.prefixRows = [entry];
		const { result: response } = await withLoggedErrors(() =>
			visitorSearch("203.0.113.7", "pixel")
		);
		const data = (await response.json()) as SearchAnswer;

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
		stubs.textRows = [{ ...entry, score: 1 }];
	});

	it("stops one address at the limit of the minute with a 429 and a reason", async () => {
		await expectAllPass(KEYWORD_SEARCH_PER_MINUTE, () => visitorSearch());
		find.mockClear();

		expect(KEYWORD_SEARCH_PER_MINUTE).toBe(120);
		await expectLimitAnswer(await visitorSearch(), "rate_limit", 60);
		// A refused request does not reach the entries.
		expect(find).not.toHaveBeenCalled();
		// Another address is not affected.
		expect((await visitorSearch("198.51.100.20")).status).toBe(200);
	});

	it("holds racing requests of one address to the limit", async () => {
		await expectRaceHeldToLimit(KEYWORD_SEARCH_PER_MINUTE, () =>
			visitorSearch()
		);
	});

	it("opens again in the next minute", async () => {
		setSystemTime(new Date("2026-11-27T10:00:05Z"));
		await sendInTurn(KEYWORD_SEARCH_PER_MINUTE, () => visitorSearch());
		const refused = await visitorSearch();
		const body = (await refused.json()) as LimitBody;

		expect(refused.status).toBe(429);
		expect(body.retryAfterSeconds).toBeGreaterThan(45);
		expect(body.retryAfterSeconds).toBeLessThanOrEqual(55);

		setSystemTime(new Date("2026-11-27T10:01:00Z"));
		expect((await visitorSearch()).status).toBe(200);
	});

	it("counts an account by its user, not by the address it comes from", async () => {
		await sendInTurn(KEYWORD_SEARCH_PER_MINUTE, () => accountSearch());

		expect((await accountSearch()).status).toBe(429);
		// Another account and a visitor are not affected.
		expect((await accountSearch({ q: "pixel art" }, "user-2")).status).toBe(
			200
		);
		expect((await visitorSearch()).status).toBe(200);
		expect(consumeQuota).not.toHaveBeenCalled();
	});

	it("counts the stop word and the empty answers too", async () => {
		await sendInTurn(KEYWORD_SEARCH_PER_MINUTE, () =>
			visitorSearch("203.0.113.7", "the")
		);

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
