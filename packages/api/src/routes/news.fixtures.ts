import { mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { matchesFilter } from "@updatenight/db/testing/memory-mongo";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";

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
	// When set, the finds, the list counts and the category counts read these
	// rows.
	dataset: undefined as Row[] | undefined,
	// The publishers the outlet lookup of a page can find.
	brands: [] as Row[],
};
export let queryFilter: Row | undefined;
// How the last news list query was chained: sort, skip, limit and select.
export let newsLog: QueryLog = {};

interface FindCall {
	filter: Row;
	projection?: Row;
}
export let findCalls: FindCall[] = [];
export let countFilters: Row[] = [];
export let pipelines: Row[][] = [];
// Every publisher query the outlet lookup ran: its filter and its fields.
export let brandQueries: { filter: Row; select?: string }[] = [];

export const findNews = mock((filter: Row, projection?: Row) => {
	queryFilter = filter;
	findCalls.push({ filter, projection });
	return fakeQuery(
		() =>
			stubs.dataset?.filter((row) => matchesFilter(row, filter)) ??
			stubs.newsItems,
		newsLog
	);
});
export const countNews = mock((filter: Row) => {
	queryFilter = filter;
	countFilters.push(filter);
	if (stubs.dataset) {
		return stubs.dataset.filter((row) => matchesFilter(row, filter)).length;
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
		matchesFilter(item, match)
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

export const findBrands = mock((filter: Row) => {
	const query: { filter: Row; select?: string } = { filter };
	brandQueries.push(query);
	const ids = ((filter._id as Row | undefined)?.$in ?? []) as string[];
	return {
		select(fields: string) {
			query.select = fields;
			return {
				lean: () =>
					Promise.resolve(
						stubs.brands.filter((brand) => ids.includes(String(brand._id)))
					),
			};
		},
	};
});

mock.module("@updatenight/db", () => ({
	Brand: { find: findBrands },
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
	const app = appWithViewer("/", news, () => ({
		id: userId,
		email: "builder@example.com",
	}));
	return app.request("/?q=release", {
		headers: { "x-forwarded-for": address },
	});
}

export function resetNewsFixtures() {
	stubs.newsItems = [{ _id: "news-1", title: "A release" }];
	queryFilter = undefined;
	newsLog = {};
	stubs.textTotal = 0;
	stubs.titleTotal = 0;
	stubs.textFailure = undefined;
	findCalls = [];
	countFilters = [];
	budgets.reset();
	stubs.dataset = undefined;
	stubs.brands = [];
	pipelines = [];
	brandQueries = [];
	findBrands.mockClear();
	findNews.mockClear();
	countNews.mockClear();
	aggregateNews.mockClear();
}
