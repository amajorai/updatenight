// Test helper: a database handle over plain arrays, for code that works on
// raw collections (the removal of an account). Filters and updates answer the
// way MongoDB does (memory-mongo.ts). Nothing here touches a database.
//
// Import it as "@updatenight/db/testing/memory-database".

import type { RemovalDatabase } from "../account-removal.ts";
import { applyUpdate, type Doc, matchesFilter } from "./memory-mongo.ts";

export interface MemoryDatabase {
	db: RemovalDatabase;
	/** Makes every write to the collection fail until it is set to null. */
	failOn: (collection: string | null) => void;
	rows: Record<string, Doc[]>;
}

export function memoryDatabase(
	seed: Record<string, Doc[]> = {}
): MemoryDatabase {
	const rows: Record<string, Doc[]> = { ...seed };
	let failing: string | null = null;
	const write = <T>(name: string, work: () => T): Promise<T> =>
		name === failing
			? Promise.reject(new Error(`${name} is away`))
			: Promise.resolve(work());
	const collection = (name: string) => ({
		deleteMany: (filter: Doc) =>
			write(name, () => {
				const before = rows[name] ?? [];
				const kept = before.filter((row) => !matchesFilter(row, filter));
				rows[name] = kept;
				return { deletedCount: before.length - kept.length };
			}),
		find: (filter: Doc) => ({
			toArray: () =>
				Promise.resolve(
					(rows[name] ?? []).filter((row) => matchesFilter(row, filter))
				),
		}),
		updateMany: (filter: Doc, update: Doc) =>
			write(name, () => {
				const found = (rows[name] ?? []).filter((row) =>
					matchesFilter(row, filter)
				);
				for (const row of found) {
					applyUpdate(row, update);
				}
				return { matchedCount: found.length };
			}),
	});
	return {
		db: { collection } as unknown as RemovalDatabase,
		failOn: (name) => {
			failing = name;
		},
		rows,
	};
}
