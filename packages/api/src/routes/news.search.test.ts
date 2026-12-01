import { beforeEach, describe, expect, it, spyOn } from "bun:test";
import {
	budgets,
	countFilters,
	countNews,
	findCalls,
	findNews,
	KEYWORD_SEARCH_PER_MINUTE,
	limitValue,
	news,
	type Row,
	resetNewsFixtures,
	searchAs,
	searchFrom,
	skipValue,
	sortValue,
	stubs,
} from "./news.fixtures.ts";

beforeEach(resetNewsFixtures);

describe("keyword search in the news", () => {
	it("searches published news by text score in the whole archive", async () => {
		stubs.textTotal = 12;
		const response = await news.request(
			"/?q=%20Open%20%20SOURCE%20model%20&page=2&limit=5"
		);
		const result = await response.json();

		expect(response.status).toBe(200);
		expect(findCalls).toHaveLength(1);
		expect(findCalls[0]?.filter).toEqual({
			$text: { $search: "open source model" },
			status: "published",
		});
		expect(findCalls[0]?.projection).toEqual({
			score: { $meta: "textScore" },
		});
		expect(sortValue).toEqual({ score: { $meta: "textScore" }, postedAt: -1 });
		expect(skipValue).toBe(5);
		expect(limitValue).toBe(5);
		expect(result).toEqual({
			items: stubs.newsItems,
			total: 12,
			page: 2,
			limit: 5,
			query: " Open  SOURCE model ",
			mode: "keyword",
		});
	});

	it("keeps the days filter when it is given with a query", async () => {
		stubs.textTotal = 1;
		const before = Date.now();
		await news.request("/?q=release&days=3");
		const after = Date.now();
		const since = (findCalls[0]?.filter.postedAt as { $gte: Date }).$gte;

		// The route reads the clock during the request, so the cutoff lies
		// between 3 days before the request started and 3 days before it ended
		expect(since.getTime()).toBeGreaterThanOrEqual(before - 3 * 86_400_000);
		expect(since.getTime()).toBeLessThanOrEqual(after - 3 * 86_400_000);
		expect(findCalls[0]?.filter.status).toBe("published");
	});

	it("never asks for news that are not published, in any lookup", async () => {
		stubs.titleTotal = 1;
		await news.request("/?q=release");
		stubs.textTotal = 1;
		await news.request("/?q=release");

		expect(findCalls).toHaveLength(2);
		expect(countFilters).toHaveLength(3);
		for (const filter of [
			...countFilters,
			...findCalls.map((call) => call.filter),
		]) {
			expect(filter.status).toBe("published");
		}
	});

	it("falls back to a title match with the text of the user escaped", async () => {
		stubs.titleTotal = 2;
		const response = await news.request(
			`/?q=${encodeURIComponent("GPT.*(")}&limit=5`
		);
		const result = (await response.json()) as Row;

		expect(findCalls).toHaveLength(1);
		expect(findCalls[0]?.filter).toEqual({
			status: "published",
			title: { $regex: "^GPT\\.\\*\\(", $options: "i" },
		});
		expect(sortValue).toEqual({ postedAt: -1 });
		expect(limitValue).toBe(5);
		expect(result.total).toBe(2);
		expect(result.mode).toBe("keyword");
	});

	it("does not fall back to the title match on a later page of text matches", async () => {
		stubs.textTotal = 3;
		stubs.newsItems = [];
		const response = await news.request("/?q=release&page=4&limit=5");
		const result = (await response.json()) as Row;

		expect(findCalls).toHaveLength(1);
		expect(findCalls[0]?.filter).toHaveProperty("$text");
		expect(result.items).toEqual([]);
		expect(result.total).toBe(3);
	});

	it("answers stop words and pattern characters with an empty list and no lookup", async () => {
		for (const q of ["the", "to be or not to be", ".*", "(", "^(a+)+$", "\\"]) {
			const response = await news.request(`/?q=${encodeURIComponent(q)}`);
			const result = await response.json();

			expect(response.status).toBe(200);
			expect(result).toEqual({
				items: [],
				total: 0,
				page: 1,
				limit: 50,
				query: q,
				mode: "keyword",
			});
		}
		expect(findNews).not.toHaveBeenCalled();
		expect(countNews).not.toHaveBeenCalled();
	});

	it("cuts a long query at 200 characters before it reaches the database", async () => {
		await news.request(`/?q=${"a1".repeat(250)}`);

		expect(countFilters[0]?.$text).toEqual({ $search: "a1".repeat(100) });
		expect(findCalls[0]?.filter.title).toEqual({
			$regex: `^${"a1".repeat(100)}`,
			$options: "i",
		});
	});

	it("answers by title when the text index cannot be asked, and keeps the query out of the log", async () => {
		const errorLog = spyOn(console, "error").mockImplementation(
			() => undefined
		);
		stubs.textFailure = new Error(
			'text index required for $text query "confidential"'
		);
		stubs.titleTotal = 1;
		const response = await news.request("/?q=confidential%20merger");
		const result = (await response.json()) as Row;
		const lines = errorLog.mock.calls.map((call) => call.join(" "));
		errorLog.mockRestore();

		expect(response.status).toBe(200);
		expect(result.total).toBe(1);
		expect(findCalls[0]?.filter).toHaveProperty("title");
		expect(lines).toHaveLength(1);
		expect(lines.join("\n")).not.toContain("confidential");
	});

	it("rejects a query above the length limit before any lookup", async () => {
		const response = await news.request(`/?q=${"x".repeat(501)}`);

		expect(response.status).toBe(400);
		expect(findNews).not.toHaveBeenCalled();
		expect(countNews).not.toHaveBeenCalled();
	});
});

describe("news search rate limit", () => {
	beforeEach(() => {
		stubs.textTotal = 1;
	});

	it("stops one address at the limit of the minute with a 429 and a reason", async () => {
		for (let i = 0; i < KEYWORD_SEARCH_PER_MINUTE; i++) {
			expect((await searchFrom("203.0.113.7")).status).toBe(200);
		}
		findNews.mockClear();
		countNews.mockClear();

		const response = await searchFrom("203.0.113.7");
		const body = (await response.json()) as {
			error: string;
			reason: string;
			retryAfterSeconds: number;
		};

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
		// A refused search does not reach the news.
		expect(findNews).not.toHaveBeenCalled();
		expect(countNews).not.toHaveBeenCalled();
		// Another address is not affected, and the list stays open.
		expect((await searchFrom("198.51.100.20")).status).toBe(200);
		expect((await news.request("/")).status).toBe(200);
	});

	it("holds racing searches of one address to the limit", async () => {
		const responses = await Promise.all(
			Array.from({ length: KEYWORD_SEARCH_PER_MINUTE + 25 }, () =>
				searchFrom("203.0.113.7")
			)
		);
		const statuses = responses.map((response) => response.status);

		expect(statuses.filter((status) => status === 200)).toHaveLength(
			KEYWORD_SEARCH_PER_MINUTE
		);
		expect(statuses.filter((status) => status === 429)).toHaveLength(25);
	});

	it("counts a query of stop words too, so it is no free request", async () => {
		for (let i = 0; i < KEYWORD_SEARCH_PER_MINUTE; i++) {
			expect((await searchFrom("203.0.113.7", "the")).status).toBe(200);
		}

		expect((await searchFrom("203.0.113.7", "the")).status).toBe(429);
		expect(countNews).not.toHaveBeenCalled();
	});

	it("counts an account by itself, not by its address", async () => {
		for (let i = 0; i < KEYWORD_SEARCH_PER_MINUTE; i++) {
			await searchFrom("203.0.113.7");
		}

		expect((await searchFrom("203.0.113.7")).status).toBe(429);
		expect((await searchAs("user-1", "203.0.113.7")).status).toBe(200);
		expect((await searchAs("user-2", "203.0.113.7")).status).toBe(200);
	});

	it("shares its counter with the keyword search of the entries", async () => {
		await searchFrom("203.0.113.7");

		const keys = [...budgets.counts.keys()];
		expect(keys).toHaveLength(1);
		expect(keys[0]?.startsWith("keyword-search:identity:")).toBe(true);
	});
});
