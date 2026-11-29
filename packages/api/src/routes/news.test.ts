import { beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

type Row = Record<string, unknown>;

let newsItems: Row[] = [{ _id: "news-1", title: "A release" }];
let queryFilter: Row | undefined;
let sortValue: Row | undefined;
let skipValue: number | undefined;
let limitValue: number | undefined;
// How many news the text index and the title match find in a search.
let textTotal = 0;
let titleTotal = 0;
let textFailure: Error | undefined;

interface FindCall {
	filter: Row;
	projection?: Row;
}
let findCalls: FindCall[] = [];
let countFilters: Row[] = [];
let selectValue: string | undefined;
// When set, the list counts and the category counts read these rows.
let dataset: Row[] | undefined;
let pipelines: Row[][] = [];

function matches(row: Row, filter: Row): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		const value = row[key];
		if (
			condition &&
			typeof condition === "object" &&
			!(condition instanceof Date)
		) {
			const operators = condition as { $gte?: Date; $in?: unknown[] };
			if (operators.$in && !operators.$in.includes(value)) {
				return false;
			}
			if (
				operators.$gte &&
				!(value instanceof Date && value >= operators.$gte)
			) {
				return false;
			}
			return true;
		}
		return value === condition;
	});
}

const newsQuery = {
	sort(value: Row) {
		sortValue = value;
		return newsQuery;
	},
	skip(value: number) {
		skipValue = value;
		return newsQuery;
	},
	limit(value: number) {
		limitValue = value;
		return newsQuery;
	},
	select(value: string) {
		selectValue = value;
		return newsQuery;
	},
	lean() {
		return newsItems;
	},
};
const findNews = mock((filter: Row, projection?: Row) => {
	queryFilter = filter;
	findCalls.push({ filter, projection });
	return newsQuery;
});
const countNews = mock((filter: Row) => {
	queryFilter = filter;
	countFilters.push(filter);
	if (dataset) {
		return dataset.filter((row) => matches(row, filter)).length;
	}
	if ("$text" in filter) {
		return textFailure ? Promise.reject(textFailure) : textTotal;
	}
	return "title" in filter ? titleTotal : 34;
});

// The counters of the rate limit, kept in memory.
const budgets = fakeBudgetDatabase();

const aggregateNews = mock((pipeline: Row[]) => {
	pipelines.push(pipeline);
	const match = (pipeline[0]?.$match ?? {}) as Row;
	const counts = new Map<string, number>();
	for (const row of (dataset ?? []).filter((item) => matches(item, match))) {
		const name = String(row.category);
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	return Promise.resolve(
		[...counts]
			.map(([name, count]) => ({ _id: name, count }))
			.sort((a, b) => b.count - a.count || a._id.localeCompare(b._id))
	);
});

mock.module("@updatenight/db", () => ({
	connectMongo: budgets.connectMongo,
	News: { aggregate: aggregateNews, countDocuments: countNews, find: findNews },
	View: budgets.View,
}));

const { news } = await import("./news.ts");
const { KEYWORD_SEARCH_PER_MINUTE } = await import("../lib/public-writes.ts");

function searchFrom(address: string, q = "release") {
	return news.request(`/?q=${encodeURIComponent(q)}`, {
		headers: { "x-forwarded-for": address },
	});
}

function searchAs(userId: string, address: string) {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", { id: userId, email: "builder@example.com" });
		await next();
	});
	app.route("/", news);
	return app.request("/?q=release", {
		headers: { "x-forwarded-for": address },
	});
}

beforeEach(() => {
	newsItems = [{ _id: "news-1", title: "A release" }];
	queryFilter = undefined;
	sortValue = undefined;
	skipValue = undefined;
	limitValue = undefined;
	textTotal = 0;
	titleTotal = 0;
	textFailure = undefined;
	findCalls = [];
	countFilters = [];
	budgets.reset();
	selectValue = undefined;
	dataset = undefined;
	pipelines = [];
	findNews.mockClear();
	countNews.mockClear();
	aggregateNews.mockClear();
});

describe("public news archive API", () => {
	it("filters published articles and applies bounded page pagination", async () => {
		const requestTime = Date.now();
		const response = await news.request("/?days=30&page=2&limit=10");
		const result = await response.json();
		const postedAfter = queryFilter?.postedAt;

		expect(response.status).toBe(200);
		expect(queryFilter?.status).toBe("published");
		expect(postedAfter instanceof Object).toBe(true);
		if (
			typeof postedAfter === "object" &&
			postedAfter !== null &&
			"$gte" in postedAfter
		) {
			expect((postedAfter.$gte as Date).getTime()).toBeGreaterThanOrEqual(
				requestTime - 30 * 86_400_000 - 5000
			);
			expect((postedAfter.$gte as Date).getTime()).toBeLessThanOrEqual(
				requestTime
			);
		}
		expect(sortValue).toEqual({ postedAt: -1 });
		expect(skipValue).toBe(10);
		expect(limitValue).toBe(10);
		expect(result).toEqual({ items: newsItems, total: 34, page: 2, limit: 10 });
	});

	it("rejects limits above the server cap before querying news", async () => {
		const response = await news.request("/?limit=201");

		expect(response.status).toBe(400);
		expect(findNews).not.toHaveBeenCalled();
	});

	it("rejects a page or a limit below 1 and fractions before querying news", async () => {
		for (const path of [
			"/?limit=0",
			"/?limit=-5",
			"/?limit=1.5",
			"/?page=0",
			"/?page=-1",
			"/?page=1.5",
			"/?q=release&limit=0",
			"/?q=release&page=0",
		]) {
			const response = await news.request(path);

			expect(response.status).toBe(400);
		}
		expect(findNews).not.toHaveBeenCalled();
		expect(countNews).not.toHaveBeenCalled();
		expect(budgets.counts.size).toBe(0);
	});

	it("does not count the list against the search limit", async () => {
		for (const path of ["/", "/?days=30&limit=6", "/?q=", "/?q=%20"]) {
			expect((await news.request(path)).status).toBe(200);
		}

		expect(budgets.counts.size).toBe(0);
	});

	it("lists the last 7 days without a query, and for a blank one", async () => {
		for (const path of ["/", "/?q=", "/?q=%20%20"]) {
			const requestTime = Date.now();
			const response = await news.request(path);
			const result = (await response.json()) as Row;
			const since = (queryFilter?.postedAt as { $gte: Date }).$gte.getTime();

			expect(response.status).toBe(200);
			expect(since).toBeGreaterThanOrEqual(requestTime - 7 * 86_400_000 - 5000);
			expect(since).toBeLessThanOrEqual(requestTime - 7 * 86_400_000 + 5000);
			expect(result).toEqual({
				items: newsItems,
				total: 34,
				page: 1,
				limit: 50,
			});
			expect(queryFilter).not.toHaveProperty("$text");
		}
	});
});

describe("keyword search in the news", () => {
	it("searches published news by text score in the whole archive", async () => {
		textTotal = 12;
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
			items: newsItems,
			total: 12,
			page: 2,
			limit: 5,
			query: " Open  SOURCE model ",
			mode: "keyword",
		});
	});

	it("keeps the days filter when it is given with a query", async () => {
		textTotal = 1;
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
		titleTotal = 1;
		await news.request("/?q=release");
		textTotal = 1;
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
		titleTotal = 2;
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
		textTotal = 3;
		newsItems = [];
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
		textFailure = new Error(
			'text index required for $text query "confidential"'
		);
		titleTotal = 1;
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
		textTotal = 1;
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

describe("public news list payload and bounds", () => {
	it("selects only the list fields by default", async () => {
		const response = await news.request("/");

		expect(response.status).toBe(200);
		expect(selectValue?.split(" ").sort()).toEqual(
			[
				"category",
				"postedAt",
				"sentiment",
				"sourceName",
				"sourceUrl",
				"summary",
				"title",
				"topics",
				"whyItMatters",
				"image",
			].sort()
		);
	});

	it("returns full documents only with fields=full", async () => {
		const response = await news.request("/?fields=full");

		expect(response.status).toBe(200);
		expect(selectValue).toBeUndefined();
	});

	it.each([
		"days=0",
		"days=3651",
		"days=1.5",
		"page=0",
		"page=10001",
		"page=2.5",
		"limit=0",
		"fields=everything",
	])("rejects %s before querying news", async (query) => {
		const response = await news.request(`/?${query}`);

		expect(response.status).toBe(400);
		expect(findNews).not.toHaveBeenCalled();
	});

	it("accepts the largest bounds callers send", async () => {
		const response = await news.request("/?days=3650&page=10000&limit=200");

		expect(response.status).toBe(200);
		expect(skipValue).toBe(9999 * 200);
	});
});

describe("news categories", () => {
	const day = 86_400_000;
	function rows(): Row[] {
		const now = Date.now();
		return [
			{
				status: "published",
				category: "launch",
				postedAt: new Date(now - day),
			},
			{
				status: "published",
				category: "launch",
				postedAt: new Date(now - 2 * day),
			},
			{
				status: "published",
				category: "launch",
				postedAt: new Date(now - 40 * day),
			},
			{
				status: "published",
				category: "research",
				postedAt: new Date(now - 3 * day),
			},
			{
				status: "published",
				category: "funding",
				postedAt: new Date(now - 50 * day),
			},
			// Never counted: drafts, and news without a category.
			{ status: "draft", category: "launch", postedAt: new Date(now - day) },
			{
				status: "draft",
				category: "deprecation",
				postedAt: new Date(now - day),
			},
			{ status: "published", postedAt: new Date(now - day) },
		];
	}

	it("filters the list by a category, with paging and the days window", async () => {
		const response = await news.request(
			"/?category=research&days=30&page=2&limit=5"
		);

		expect(response.status).toBe(200);
		expect(queryFilter?.status).toBe("published");
		expect(queryFilter?.category).toBe("research");
		expect(queryFilter?.postedAt).toHaveProperty("$gte");
		expect(skipValue).toBe(5);
		expect(limitValue).toBe(5);
	});

	it("combines the category with a keyword search", async () => {
		textTotal = 2;
		await news.request("/?q=release&category=launch");

		expect(findCalls[0]?.filter).toEqual({
			$text: { $search: "release" },
			status: "published",
			category: "launch",
		});
	});

	it.each([
		"bogus",
		"Launch",
		"",
		"launch,research",
	])("rejects the category %p before querying news", async (value) => {
		const response = await news.request(
			`/?category=${encodeURIComponent(value)}`
		);

		expect(response.status).toBe(400);
		expect(findNews).not.toHaveBeenCalled();
		expect(countNews).not.toHaveBeenCalled();
	});

	it("counts published news per category, most used first, cached like the entry facets", async () => {
		dataset = rows();
		const response = await news.request("/categories");

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=300, s-maxage=300"
		);
		expect(await response.json()).toEqual({
			items: [
				{ name: "launch", count: 3 },
				{ name: "funding", count: 1 },
				{ name: "research", count: 1 },
			],
		});
	});

	it("gives counts equal to the totals of the list filtered by each category", async () => {
		for (const days of [undefined, 30]) {
			dataset = rows();
			const window = days ? `?days=${days}` : "";
			const facets = (await (
				await news.request(`/categories${window}`)
			).json()) as { items: { count: number; name: string }[] };

			expect(facets.items.length).toBeGreaterThan(0);
			for (const { name, count } of facets.items) {
				const list = (await (
					await news.request(`/?category=${name}&days=${days ?? 3650}`)
				).json()) as { total: number };
				expect(list.total).toBe(count);
			}
		}
	});

	it("uses the same visibility filter as the list", async () => {
		await news.request("/?days=30");
		const listFilter = queryFilter as Row;
		await news.request("/categories?days=30");
		const match = pipelines[0]?.[0]?.$match as Row;

		expect(match.status).toBe(listFilter.status);
		expect(match.status).toBe("published");
		expect(match.category).toEqual({
			$in: [
				"launch",
				"research",
				"acquisition",
				"update",
				"deprecation",
				"funding",
				"community",
				"other",
			],
		});
	});

	it.each([
		"days=0",
		"days=3651",
		"days=1.5",
	])("rejects %s on the counts", async (query) => {
		const response = await news.request(`/categories?${query}`);

		expect(response.status).toBe(400);
		expect(aggregateNews).not.toHaveBeenCalled();
	});
});
