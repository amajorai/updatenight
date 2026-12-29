// Test helper: the launches collection in memory, with its unique indexes.
// A write that would give two rows one place, or one project two open
// launches, throws MongoDB's duplicate key error and changes nothing, so a
// test can run many requests at once and count what they got.
//
// Import it as "@updatenight/db/testing/memory-launches".

import { fakeQuery } from "./fake-query.ts";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
	sortRows,
} from "./memory-mongo.ts";

const UNIQUE = [["day", "lane", "place"], ["openFor"], ["checkoutKey"]];
/** The field of each index that decides whether a row is in it. */
const PARTIAL = ["place", "openFor", "checkoutKey"];

function assertUnique(rows: readonly Doc[], next: Doc): void {
	for (const [position, fields] of UNIQUE.entries()) {
		if (next[PARTIAL[position] as string] == null) {
			continue;
		}
		const clash = rows.some(
			(row) =>
				row._id !== next._id &&
				fields.every((field) => row[field] === next[field])
		);
		if (clash) {
			throw Object.assign(new Error(`E11000 ${fields.join("_")}`), {
				code: 11_000,
				keyPattern: Object.fromEntries(fields.map((field) => [field, 1])),
			});
		}
	}
}

export function memoryLaunches(rows: Doc[] = []) {
	let sequence = 0;
	const matching = (filter: unknown) =>
		rows.filter((row) => matchesFilter(row, filter));
	const write = (row: Doc, update: unknown): Doc => {
		const next = structuredClone(row);
		applyUpdate(next, update);
		assertUnique(rows, next);
		for (const key of Object.keys(row)) {
			delete row[key];
		}
		return Object.assign(row, next);
	};
	return {
		rows,
		create: async (doc: Doc) => {
			// A turn of the event loop, as a real write has, so requests that
			// run at once do meet here.
			await Promise.resolve();
			sequence += 1;
			const now = new Date();
			const row: Doc = {
				_id: `f${sequence.toString(16).padStart(23, "0")}`,
				createdAt: now,
				likedBy: [],
				updatedAt: now,
				...structuredClone(doc),
			};
			assertUnique(rows, row);
			rows.push(row);
			return { ...structuredClone(row), toObject: () => structuredClone(row) };
		},
		find: (filter: unknown) =>
			fakeQuery((log) => {
				const found = matching(filter);
				const sorted = log.sort ? sortRows(found, log.sort) : found;
				return structuredClone(sorted.slice(0, log.limit));
			}),
		findOne: (filter: unknown) =>
			fakeQuery(() => structuredClone(matching(filter)[0] ?? null)),
		findOneAndUpdate: (filter: unknown, update: unknown) =>
			fakeQuery(() => {
				const row = matching(filter)[0];
				return row ? structuredClone(write(row, update)) : null;
			}),
		updateMany: async (filter: unknown, update: unknown) => {
			await Promise.resolve();
			const found = matching(filter);
			for (const row of found) {
				write(row, update);
			}
			return { matchedCount: found.length, modifiedCount: found.length };
		},
		updateOne: async (filter: unknown, update: unknown) => {
			await Promise.resolve();
			const row = matching(filter)[0];
			if (row) {
				write(row, update);
			}
			return { matchedCount: row ? 1 : 0, modifiedCount: row ? 1 : 0 };
		},
	};
}
