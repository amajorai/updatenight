import { beforeEach, describe, expect, it } from "bun:test";
import { NEWS_EXCLUDED_FIELDS } from "../lib/news-list.ts";
import {
	aggregateNews,
	budgets,
	countNews,
	findCalls,
	findNews,
	news,
	newsLog,
	pipelines,
	queryFilter,
	type Row,
	resetNewsFixtures,
	stubs,
} from "./news.fixtures.ts";

beforeEach(resetNewsFixtures);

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
		expect(newsLog.sort).toEqual({ postedAt: -1 });
		expect(newsLog.skip).toBe(10);
		expect(newsLog.limit).toBe(10);
		expect(result).toEqual({
			items: stubs.newsItems,
			total: 34,
			page: 2,
			limit: 10,
		});
	});

	it("keeps stories that came in later out of the list and its count", async () => {
		const story = (_id: string, ingestedAt: string) => ({
			_id,
			ingestedAt: new Date(ingestedAt),
			postedAt: new Date(),
			status: "published",
		});
		stubs.dataset = [
			story("later", "2026-12-31T10:00:01.000Z"),
			story("before", "2026-12-31T09:00:00.000Z"),
		];
		const response = await news.request("/?asOf=2026-12-31T10:00:00.000Z");
		const result = await response.json();

		expect(result.items.map((item: Row) => item._id)).toEqual(["before"]);
		expect(result.total).toBe(1);

		await news.request("/");
		expect(queryFilter?.ingestedAt).toBeUndefined();
		expect((await news.request("/?asOf=yesterday")).status).toBe(400);
	});

	it("finds the news of a topic by any spelling, over the whole archive", async () => {
		for (const topic of ["ai-agents", "agents", "AI%20Agents"]) {
			const response = await news.request(`/?topic=${topic}`);
			expect(response.status).toBe(200);
			expect(queryFilter?.topics).toBe("ai-agents");
			expect(queryFilter?.status).toBe("published");
			expect(queryFilter?.postedAt).toBeUndefined();
		}
		await news.request("/?topic=policy&days=30");
		expect(queryFilter?.topics).toBe("ai-policy");
		expect(queryFilter?.postedAt).toBeDefined();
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
				items: stubs.newsItems,
				total: 34,
				page: 1,
				limit: 50,
			});
			expect(queryFilter).not.toHaveProperty("$text");
		}
	});
});

describe("public news list payload and bounds", () => {
	// brandId is read for the outlet lookup only; news.outlets.test.ts shows
	// that no answer carries it.
	it("selects only the list fields and the outlet reference by default", async () => {
		const response = await news.request("/");

		expect(response.status).toBe(200);
		expect(newsLog.select?.split(" ").sort()).toEqual(
			[
				"brandId",
				"category",
				"compiled.sources",
				"postedAt",
				"sentiment",
				"source.kind",
				"sourceName",
				"sourceUrl",
				"summary",
				"title",
				"topics",
				"whyItMatters",
				"image",
				"media",
			].sort()
		);
	});

	it("returns full documents only with fields=full", async () => {
		const response = await news.request("/?fields=full");

		expect(response.status).toBe(200);
		expect(newsLog.select).toBe(NEWS_EXCLUDED_FIELDS);
		expect(NEWS_EXCLUDED_FIELDS.split(" ").sort()).toEqual([
			"-aiModel",
			"-aiProcessed",
			"-aiProcessedAt",
			"-imageCheckedAt",
			"-imageOrigin",
			"-imageSkip",
			"-imageSource",
			"-mediaCheckedAt",
			"-source.ref",
			"-sourceKey",
		]);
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
		expect(newsLog.skip).toBe(9999 * 200);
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
		expect(newsLog.skip).toBe(5);
		expect(newsLog.limit).toBe(5);
	});

	it("combines the category with a keyword search", async () => {
		stubs.textTotal = 2;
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
		stubs.dataset = rows();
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
			stubs.dataset = rows();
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
