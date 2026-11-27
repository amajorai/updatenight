import { beforeEach, describe, expect, it, mock } from "bun:test";

let newsItems: Record<string, unknown>[] = [
	{ _id: "news-1", title: "A release" },
];
let queryFilter: Record<string, unknown> | undefined;
let sortValue: Record<string, number> | undefined;
let skipValue: number | undefined;
let limitValue: number | undefined;
let selectValue: string | undefined;

const newsQuery = {
	sort(value: Record<string, number>) {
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
const findNews = mock((filter: Record<string, unknown>) => {
	queryFilter = filter;
	return newsQuery;
});
const countNews = mock((filter: Record<string, unknown>) => {
	queryFilter = filter;
	return 34;
});

mock.module("@updatenight/db", () => ({
	News: { countDocuments: countNews, find: findNews },
}));

const { news } = await import("./news.ts");

beforeEach(() => {
	newsItems = [{ _id: "news-1", title: "A release" }];
	queryFilter = undefined;
	sortValue = undefined;
	skipValue = undefined;
	limitValue = undefined;
	selectValue = undefined;
	findNews.mockClear();
	countNews.mockClear();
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
