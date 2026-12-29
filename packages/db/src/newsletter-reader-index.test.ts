import { describe, expect, it } from "bun:test";
import {
	ensureReaderAccountIndex,
	HAS_ACCOUNT,
	READER_ACCOUNT_INDEX,
	type ReaderIndexCollection,
} from "./newsletter-reader-index.ts";

/** A readers collection that answers `found` and notes what it is asked. */
function collectionWith(found: unknown[], refuse?: Error) {
	const made: { keys: unknown; options: Record<string, unknown> }[] = [];
	const collection: ReaderIndexCollection = {
		aggregate: () => ({ toArray: () => Promise.resolve(found) }),
		createIndex: (keys, options) => {
			if (refuse) {
				return Promise.reject(refuse);
			}
			made.push({ keys, options });
			return Promise.resolve(String(options.name));
		},
	};
	return { collection, made };
}

describe("one reader per account", () => {
	it("becomes a unique index when no account has two readers", async () => {
		const { collection, made } = collectionWith([]);
		const lines: string[] = [];
		expect(
			await ensureReaderAccountIndex(collection, (line) => lines.push(line))
		).toEqual({ state: "ready" });
		expect(made).toEqual([
			{
				keys: { userId: 1 },
				options: {
					name: READER_ACCOUNT_INDEX,
					partialFilterExpression: HAS_ACCOUNT,
					unique: true,
				},
			},
		]);
		expect(lines).toEqual([]);
	});

	it("says how many accounts have more, and makes no index", async () => {
		const { collection, made } = collectionWith([{ accounts: 2 }]);
		const lines: string[] = [];
		expect(
			await ensureReaderAccountIndex(collection, (line) => lines.push(line))
		).toEqual({ state: "duplicates", accounts: 2 });
		expect(made).toEqual([]);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("2 accounts have more than one reader");
	});

	it("goes on when the database refuses, without naming a value", async () => {
		const error = Object.assign(
			new Error("E11000 dup key: { userId: 'b00000000000000000000001' }"),
			{ code: 11_000 }
		);
		const { collection } = collectionWith([], error);
		const lines: string[] = [];
		expect(
			await ensureReaderAccountIndex(collection, (line) => lines.push(line))
		).toEqual({ state: "failed" });
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("11000");
		expect(lines[0]).not.toContain("b00000000000000000000001");
	});
});
