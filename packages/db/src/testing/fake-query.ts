// Test helper: a stand-in for a mongoose query. Model stubs return it from
// find, findOne and friends so the code under test can chain select, sort,
// skip, limit, populate and session, then await it directly or through
// lean() or exec(). The last argument of each chained call is written to
// `log`, so a test can assert how the query was built.
//
// Import it as "@updatenight/db/testing/fake-query".

import type { SortSpec } from "./memory-mongo.ts";

export interface QueryLog {
	limit?: number;
	populate?: unknown;
	select?: string;
	session?: unknown;
	skip?: number;
	sort?: SortSpec;
}

export interface FakeQuery<T> extends PromiseLike<T> {
	distinct(field: string): Promise<unknown[]>;
	exec(): Promise<T>;
	lean(): Promise<T>;
	limit(value: number): FakeQuery<T>;
	populate(path?: unknown, fields?: unknown): FakeQuery<T>;
	select(value?: unknown): FakeQuery<T>;
	session(value?: unknown): FakeQuery<T>;
	skip(value: number): FakeQuery<T>;
	sort(value?: unknown): FakeQuery<T>;
}

type Result<T> = T | Promise<T>;

// `result` is the answer, or a function that computes it when the query
// runs (from the current test state and the finished log). A rejected
// promise makes the query fail.
export function fakeQuery<T>(
	result: Result<T> | ((log: QueryLog) => Result<T>),
	log: QueryLog = {}
): FakeQuery<T> {
	const run = (): Promise<T> =>
		Promise.resolve(
			typeof result === "function"
				? (result as (log: QueryLog) => Result<T>)(log)
				: result
		);
	const chain: FakeQuery<T> = {
		distinct: async (field) => {
			const rows = await run();
			return Array.isArray(rows)
				? rows.map((row) => (row as Record<string, unknown>)[field])
				: [];
		},
		exec: run,
		lean: run,
		limit: (value) => {
			log.limit = value;
			return chain;
		},
		populate: (path) => {
			log.populate = path;
			return chain;
		},
		select: (value) => {
			log.select = value as string;
			return chain;
		},
		session: (value) => {
			log.session = value;
			return chain;
		},
		skip: (value) => {
			log.skip = value;
			return chain;
		},
		sort: (value) => {
			log.sort = value as SortSpec;
			return chain;
		},
		// biome-ignore lint/suspicious/noThenProperty: a mongoose query is awaitable
		then: (resolve, reject) => run().then(resolve, reject),
	};
	return chain;
}
