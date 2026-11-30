import { mock } from "bun:test";

// A fake MongoDB layer for the library on a server without transactions. Each
// fake call is atomic and yields before it runs, like a single-document
// operation, so concurrent library calls interleave between their steps.
// Shared by personal-library.standalone.test.ts, which registers
// resetStandaloneLibrary as its beforeEach hook.

export type Row = Record<string, unknown> & { _id: string };

const STANDALONE_REFUSAL = Object.assign(
	new Error(
		"Transaction numbers are only allowed on a replica set member or mongos"
	),
	{ code: 20, codeName: "IllegalOperation" }
);

export let saves: Row[] = [];
export let folders: Row[] = [];
export let paidUsers = new Set<string>();
// What the transaction of a session throws. A test may set it;
// resetStandaloneLibrary puts it back before each test.
export const stubs = { transactionFailure: STANDALONE_REFUSAL as unknown };
let slotIndexBuilt = false;
export let slotWritesBeforeIndex = 0;
let nextId = 0;

export const newId = () => (++nextId).toString(16).padStart(24, "0");
const yieldTurn = () => Promise.resolve();

function matches(row: Row, filter: Record<string, unknown>): boolean {
	return Object.entries(filter).every(([field, expected]) => {
		const actual = row[field];
		if (expected && typeof expected === "object") {
			const condition = expected as { $exists?: boolean; $in?: unknown[] };
			if (condition.$exists !== undefined) {
				return (actual !== undefined) === condition.$exists;
			}
			if (condition.$in) {
				return condition.$in.map(String).includes(String(actual));
			}
		}
		if (Array.isArray(actual)) {
			return actual.map(String).includes(String(expected));
		}
		return (actual ?? null) === (expected ?? null);
	});
}

function duplicate(keyPattern: Record<string, number>) {
	return Object.assign(new Error("E11000 duplicate key error"), {
		code: 11_000,
		keyPattern,
	});
}

// The unique index of the Save model: one personal save per user and entry.
function assertUnique(candidate: Row) {
	for (const other of saves) {
		if (other._id === candidate._id || other.userId !== candidate.userId) {
			continue;
		}
		if (
			other.entryId === candidate.entryId &&
			(other.organizationId ?? null) === null &&
			(candidate.organizationId ?? null) === null
		) {
			throw duplicate({ userId: 1, entryId: 1 });
		}
	}
}

// The unique slot index of the Collection model. It only holds once the
// library has built it, so a write that relies on it too early is counted.
function assertFreeSlot(candidate: Row) {
	if (candidate.freeFolderSlot === undefined) {
		return;
	}
	if (!slotIndexBuilt) {
		slotWritesBeforeIndex++;
		return;
	}
	for (const other of folders) {
		if (
			other._id !== candidate._id &&
			other.userId === candidate.userId &&
			other.freeFolderSlot === candidate.freeFolderSlot
		) {
			throw duplicate({ userId: 1, freeFolderSlot: 1 });
		}
	}
}

type Chain<T> = Promise<T> & {
	lean(): Chain<T>;
	limit(value: number): Chain<T>;
	session(): Chain<T>;
	sort(): Chain<T>;
};

function query<T>(run: (limit: number) => T): Chain<T> {
	let limit = Number.POSITIVE_INFINITY;
	const chain = yieldTurn().then(() => run(limit)) as Chain<T>;
	chain.lean = () => chain;
	chain.limit = (value) => {
		limit = value;
		return chain;
	};
	chain.session = () => chain;
	chain.sort = () => chain;
	return chain;
}

function pull(row: Row, update: Record<string, unknown>) {
	const pulled = (update.$pull as { collectionIds?: unknown } | undefined)
		?.collectionIds;
	if (pulled === undefined) {
		return false;
	}
	const gone = (
		typeof pulled === "object" && pulled !== null
			? (pulled as { $in: unknown[] }).$in
			: [pulled]
	).map(String);
	row.collectionIds = (row.collectionIds as unknown[]).filter(
		(value) => !gone.includes(String(value))
	);
	return true;
}

export const startSession = mock(async () => ({
	endSession: async () => undefined,
	withTransaction: async () => {
		await yieldTurn();
		throw stubs.transactionFailure;
	},
}));
export const lockWrites = mock(async () => ({ modifiedCount: 1 }));
export const createIndex = mock(async (_keys: unknown, _options: unknown) => {
	await yieldTurn();
	slotIndexBuilt = true;
	return "userId_1_freeFolderSlot_1";
});

const Save = {
	countDocuments: (filter: Record<string, unknown>) =>
		query(() => saves.filter((row) => matches(row, filter)).length),
	create: async (documents: Record<string, unknown>[], options?: unknown) => {
		await yieldTurn();
		if (options !== undefined) {
			throw new Error("A standalone write must not carry a session");
		}
		const row = { ...documents[0], _id: newId() } as Row;
		assertUnique(row);
		saves.push(row);
		return [row];
	},
	find: (filter: Record<string, unknown>) =>
		query((limit) =>
			saves.filter((row) => matches(row, filter)).slice(0, limit)
		),
	findOne: (filter: Record<string, unknown>) =>
		query(() => saves.find((row) => matches(row, filter)) ?? null),
	findOneAndDelete: async (filter: Record<string, unknown>) => {
		await yieldTurn();
		const row = saves.find((candidate) => matches(candidate, filter)) ?? null;
		saves = saves.filter((candidate) => candidate !== row);
		return row;
	},
	findOneAndUpdate: async (
		filter: Record<string, unknown>,
		update: Record<string, unknown>
	) => {
		await yieldTurn();
		const row = saves.find((candidate) => matches(candidate, filter));
		if (!row) {
			return null;
		}
		if (!pull(row, update)) {
			for (const [field, value] of Object.entries(update)) {
				if (value !== undefined) {
					row[field] = value;
				}
			}
		}
		return row;
	},
	updateMany: async (
		filter: Record<string, unknown>,
		update: Record<string, unknown>
	) => {
		await yieldTurn();
		for (const row of saves.filter((candidate) => matches(candidate, filter))) {
			pull(row, update);
		}
		return { acknowledged: true };
	},
};

const Collection = {
	collection: { createIndex },
	schema: {
		indexes: () => [
			[{ userId: 1, createdAt: -1 }, {}],
			[
				{ userId: 1, freeFolderSlot: 1 },
				{
					unique: true,
					partialFilterExpression: { freeFolderSlot: { $exists: true } },
				},
			],
		],
	},
	countDocuments: (filter: Record<string, unknown>) =>
		query(() => folders.filter((row) => matches(row, filter)).length),
	create: async (document: Record<string, unknown>) => {
		await yieldTurn();
		const row = { ...document, _id: newId() } as Row;
		assertFreeSlot(row);
		folders.push(row);
		return row;
	},
	find: (filter: Record<string, unknown>) =>
		query((limit) =>
			folders.filter((row) => matches(row, filter)).slice(0, limit)
		),
	findOneAndDelete: async (filter: Record<string, unknown>) => {
		await yieldTurn();
		const row = folders.find((candidate) => matches(candidate, filter)) ?? null;
		folders = folders.filter((candidate) => candidate !== row);
		return row;
	},
	updateOne: async (
		filter: Record<string, unknown>,
		update: { $set: Record<string, unknown> }
	) => {
		await yieldTurn();
		const row = folders.find((candidate) => matches(candidate, filter));
		if (!row) {
			return { matchedCount: 0 };
		}
		assertFreeSlot({ ...row, ...update.$set });
		Object.assign(row, update.$set);
		return { matchedCount: 1 };
	},
};

mock.module("@updatenight/db", () => ({
	// lib/quota.ts imports the raw client; the library tier lookup never uses it.
	client: {},
	Collection,
	connectMongo: async () => ({
		connection: {
			getClient: () => ({
				db: () => ({ collection: () => ({ updateOne: lockWrites }) }),
			}),
		},
		startSession,
	}),
	Save,
	Subscription: {
		findOne: (filter: { userId: string }) => ({
			lean: async () =>
				paidUsers.has(filter.userId) ? { status: "active", tier: "pro" } : null,
		}),
	},
}));

export const {
	createPersonalCollection,
	createPersonalSave,
	deletePersonalCollection,
	deletePersonalSave,
	LibraryLimitError,
	updatePersonalSave,
} = await import("./personal-library.ts");

export const entry = () => newId();
export const personalSaves = (userId: string) =>
	saves.filter((row) => row.userId === userId);
export const foldersOf = (userId: string) =>
	folders.filter((row) => row.userId === userId);

export function settled(results: PromiseSettledResult<unknown>[]) {
	return {
		fulfilled: results.filter((result) => result.status === "fulfilled").length,
		limited: results.filter(
			(result) =>
				result.status === "rejected" &&
				result.reason instanceof LibraryLimitError
		).length,
	};
}

export function resetStandaloneLibrary() {
	saves = [];
	folders = [];
	paidUsers = new Set();
	stubs.transactionFailure = STANDALONE_REFUSAL;
	slotWritesBeforeIndex = 0;
}
