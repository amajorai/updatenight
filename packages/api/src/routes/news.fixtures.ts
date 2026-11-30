import { mock } from "bun:test";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

// Shared stand-ins of the news.*.test.ts files. Each file registers
// resetNewsFixtures as its beforeEach hook.

export type Row = Record<string, unknown>;

// Inputs of the stand-ins that a test may set. resetNewsFixtures puts them
// back before each test.
export const stubs = {
	newsItems: [{ _id: "news-1", title: "A release" }] as Row[],
	// How many news the text index and the title match find in a search.
	textTotal: 0,
	titleTotal: 0,
	textFailure: undefined as Error | undefined,
	// When set, the list counts and the category counts read these rows.
	dataset: undefined as Row[] | undefined,
};
export let queryFilter: Row | undefined;
export let sortValue: Row | undefined;
export let skipValue: number | undefined;
export let limitValue: number | undefined;

interface FindCall {
	filter: Row;
	projection?: Row;
}
export let findCalls: FindCall[] = [];
export let countFilters: Row[] = [];
export let selectValue: string | undefined;
export let pipelines: Row[][] = [];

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
		return stubs.newsItems;
	},
};
export const findNews = mock((filter: Row, projection?: Row) => {
	queryFilter = filter;
	findCalls.push({ filter, projection });
	return newsQuery;
});
export const countNews = mock((filter: Row) => {
	queryFilter = filter;
	countFilters.push(filter);
	if (stubs.dataset) {
		return stubs.dataset.filter((row) => matches(row, filter)).length;
	}
	if ("$text" in filter) {
		return stubs.textFailure
			? Promise.reject(stubs.textFailure)
			: stubs.textTotal;
	}
	return "title" in filter ? stubs.titleTotal : 34;
});

// The counters of the rate limit, kept in memory.
export const budgets = fakeBudgetDatabase();

export const aggregateNews = mock((pipeline: Row[]) => {
	pipelines.push(pipeline);
	const match = (pipeline[0]?.$match ?? {}) as Row;
	const counts = new Map<string, number>();
	for (const row of (stubs.dataset ?? []).filter((item) =>
		matches(item, match)
	)) {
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

export const { news } = await import("./news.ts");
export const { KEYWORD_SEARCH_PER_MINUTE } = await import(
	"../lib/public-writes.ts"
);

export function searchFrom(address: string, q = "release") {
	return news.request(`/?q=${encodeURIComponent(q)}`, {
		headers: { "x-forwarded-for": address },
	});
}

export function searchAs(userId: string, address: string) {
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

export function resetNewsFixtures() {
	stubs.newsItems = [{ _id: "news-1", title: "A release" }];
	queryFilter = undefined;
	sortValue = undefined;
	skipValue = undefined;
	limitValue = undefined;
	stubs.textTotal = 0;
	stubs.titleTotal = 0;
	stubs.textFailure = undefined;
	findCalls = [];
	countFilters = [];
	budgets.reset();
	selectValue = undefined;
	stubs.dataset = undefined;
	pipelines = [];
	findNews.mockClear();
	countNews.mockClear();
	aggregateNews.mockClear();
}
