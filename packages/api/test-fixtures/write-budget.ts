import { mock } from "bun:test";

// Stands in for the Mongo budget counters behind public write admission
// (lib/public-writes.ts): connectMongo hands out a client whose every
// collection is the budget collection, and reserveBudget is its updateOne.
// A route test passes connectMongo and createIndex to its
// mock.module("@updatenight/db") and calls reset() before each test.

const ADMITTED = { modifiedCount: 1, upsertedCount: 0 };
const SPENT = { modifiedCount: 0, upsertedCount: 0 };

export function fakeWriteBudget() {
	const reserveBudget = mock(async () => ADMITTED);
	const createIndex = mock(async () => "index");
	const budgetCollection = { createIndex, updateOne: reserveBudget };
	const connectMongo = mock(async () => ({
		connection: {
			getClient: () => ({
				db: () => ({ collection: () => budgetCollection }),
			}),
		},
	}));
	return {
		connectMongo,
		createIndex,
		reserveBudget,
		// Clears the recorded calls and admits every write again.
		reset() {
			reserveBudget.mockClear();
			reserveBudget.mockImplementation(async () => ADMITTED);
		},
		// Every later reservation finds the budget used up.
		spend() {
			reserveBudget.mockImplementation(async () => SPENT);
		},
	};
}
