import { beforeEach, describe, expect, it, mock } from "bun:test";
import { QUOTAS } from "@updatenight/config";

// A fake MongoDB layer for the library on a server without transactions. Each
// fake call is atomic and yields before it runs, like a single-document
// operation, so concurrent library calls interleave between their steps.

type Row = Record<string, unknown> & { _id: string };

const STANDALONE_REFUSAL = Object.assign(
	new Error(
		"Transaction numbers are only allowed on a replica set member or mongos"
	),
	{ code: 20, codeName: "IllegalOperation" }
);

let saves: Row[] = [];
let folders: Row[] = [];
let paidUsers = new Set<string>();
let transactionFailure: unknown = STANDALONE_REFUSAL;
let slotIndexBuilt = false;
let slotWritesBeforeIndex = 0;
let nextId = 0;

const newId = () => (++nextId).toString(16).padStart(24, "0");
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

const startSession = mock(async () => ({
	endSession: async () => undefined,
	withTransaction: async () => {
		await yieldTurn();
		throw transactionFailure;
	},
}));
const lockWrites = mock(async () => ({ modifiedCount: 1 }));
const createIndex = mock(async (_keys: unknown, _options: unknown) => {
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

const {
	createPersonalCollection,
	createPersonalSave,
	deletePersonalCollection,
	deletePersonalSave,
	LibraryLimitError,
	updatePersonalSave,
} = await import("./personal-library.ts");

const entry = () => newId();
const personalSaves = (userId: string) =>
	saves.filter((row) => row.userId === userId);
const foldersOf = (userId: string) =>
	folders.filter((row) => row.userId === userId);

function settled(results: PromiseSettledResult<unknown>[]) {
	return {
		fulfilled: results.filter((result) => result.status === "fulfilled").length,
		limited: results.filter(
			(result) =>
				result.status === "rejected" &&
				result.reason instanceof LibraryLimitError
		).length,
	};
}

beforeEach(() => {
	saves = [];
	folders = [];
	paidUsers = new Set();
	transactionFailure = STANDALONE_REFUSAL;
	slotWritesBeforeIndex = 0;
});

// The order of the first two tests matters: support is detected once per
// process, and the first test runs before that detection.
describe("personal library on a MongoDB without transactions", () => {
	it("does not mistake another transaction failure for a standalone server", async () => {
		for (const failure of [
			Object.assign(new Error("WriteConflict"), { code: 112 }),
			Object.assign(new Error("Some other illegal operation"), { code: 20 }),
			new Error(
				"Transaction numbers are only allowed on a replica set member or mongos"
			),
		]) {
			transactionFailure = failure;
			await expect(
				createPersonalSave("user-a", { entryId: entry() })
			).rejects.toBe(failure);
		}
		expect(saves).toHaveLength(0);
		expect(startSession).toHaveBeenCalledTimes(3);
	});

	it("detects the standalone server on the first refusal and stops asking for transactions", async () => {
		startSession.mockClear();
		lockWrites.mockClear();
		const first = await createPersonalSave("user-a", { entryId: entry() });

		expect(first.userId).toBe("user-a");
		expect(startSession).toHaveBeenCalledTimes(1);

		const second = await createPersonalSave("user-a", { entryId: entry() });
		await updatePersonalSave("user-a", second._id, { note: "kept" });
		await deletePersonalSave("user-a", { saveId: second._id });
		await deletePersonalCollection("user-a", newId());

		expect(startSession).toHaveBeenCalledTimes(1);
		expect(lockWrites).toHaveBeenCalledTimes(1);
		expect(personalSaves("user-a")).toHaveLength(1);
	});

	it("does not limit the saves of a free account", async () => {
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, () =>
				createPersonalSave("collector", { entryId: entry() })
			)
		);

		expect(settled(results)).toEqual({ fulfilled: 30, limited: 0 });
		expect(personalSaves("collector")).toHaveLength(30);
	});

	it("creates one save when the same entry is saved twenty times at once", async () => {
		const entryId = entry();
		for (const userId of ["free-user", "paid-user"]) {
			if (userId === "paid-user") {
				paidUsers.add(userId);
			}
			const results = await Promise.all(
				Array.from({ length: 20 }, () =>
					createPersonalSave(userId, { entryId })
				)
			);

			expect(new Set(results.map((save) => save._id)).size).toBe(1);
			expect(personalSaves(userId)).toHaveLength(1);
		}
	});

	it("holds the free folder limit when thirty folder requests race", async () => {
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, (_, index) =>
				createPersonalCollection("racer", `Folder ${index}`)
			)
		);

		expect(settled(results)).toEqual({
			fulfilled: QUOTAS.freeFolderMax,
			limited: 30 - QUOTAS.freeFolderMax,
		});
		expect(foldersOf("racer")).toHaveLength(QUOTAS.freeFolderMax);
		expect(
			foldersOf("racer")
				.map((row) => row.freeFolderSlot)
				.sort()
		).toEqual([0, 1, 2]);
		expect(createIndex).toHaveBeenCalledWith(
			{ userId: 1, freeFolderSlot: 1 },
			{
				unique: true,
				partialFilterExpression: { freeFolderSlot: { $exists: true } },
			}
		);
		expect(slotWritesBeforeIndex).toBe(0);
		// Another free user has the full limit of their own.
		await createPersonalCollection("someone-else", "Mine");
		expect(foldersOf("someone-else")).toHaveLength(1);
	});

	it("counts folders from a paid plan toward the limit and frees a slot on delete", async () => {
		for (let index = 0; index < 2; index++) {
			folders.push({ _id: newId(), userId: "downgraded", name: "Old" });
		}
		const results = await Promise.allSettled(
			Array.from({ length: 10 }, () =>
				createPersonalCollection("downgraded", "New")
			)
		);

		expect(settled(results)).toEqual({ fulfilled: 1, limited: 9 });
		expect(foldersOf("downgraded")).toHaveLength(QUOTAS.freeFolderMax);

		await deletePersonalCollection(
			"downgraded",
			foldersOf("downgraded")[0]._id
		);
		const refill = await Promise.allSettled(
			Array.from({ length: 10 }, () =>
				createPersonalCollection("downgraded", "Again")
			)
		);

		expect(settled(refill)).toEqual({ fulfilled: 1, limited: 9 });
		expect(foldersOf("downgraded")).toHaveLength(QUOTAS.freeFolderMax);
	});

	it("refuses a free user who is over the limit from a paid plan and keeps the folders", async () => {
		for (let index = 0; index < 8; index++) {
			folders.push({ _id: newId(), userId: "lapsed", name: "Old" });
		}

		await expect(
			createPersonalCollection("lapsed", "One more")
		).rejects.toBeInstanceOf(LibraryLimitError);
		expect(foldersOf("lapsed")).toHaveLength(8);
	});

	it("lets a free user file saves into their own folders only", async () => {
		const folder = await createPersonalCollection("free-user", "Mine");
		const foreign = await createPersonalCollection("other-free", "Theirs");
		const save = await createPersonalSave("free-user", {
			entryId: entry(),
			collectionIds: [folder._id],
		});

		expect(save.collectionIds).toEqual([folder._id]);
		await expect(
			createPersonalSave("free-user", {
				entryId: entry(),
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
		await expect(
			updatePersonalSave("free-user", save._id, {
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
	});

	it("leaves paid users without a folder limit and keeps their folders their own", async () => {
		paidUsers.add("paid");
		paidUsers.add("other-paid");
		for (let index = 0; index < 10; index++) {
			await createPersonalCollection("paid", `Extra ${index}`);
		}
		expect(foldersOf("paid")).toHaveLength(10);
		expect(
			foldersOf("paid").every((row) => row.freeFolderSlot === undefined)
		).toBe(true);
		const folder = await createPersonalCollection("paid", "Projects");
		const foreign = await createPersonalCollection("other-paid", "Theirs");
		const results = await Promise.all(
			Array.from({ length: 12 }, () =>
				createPersonalSave("paid", {
					entryId: entry(),
					collectionIds: [folder._id],
				})
			)
		);

		expect(results).toHaveLength(12);
		expect(results[0].collectionIds).toEqual([folder._id]);
		await expect(
			createPersonalSave("paid", {
				entryId: entry(),
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
		await expect(
			updatePersonalSave("paid", results[0]._id, {
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
	});

	it("leaves a folder that is deleted during the writes on no save", async () => {
		paidUsers.add("paid");
		const folder = await createPersonalCollection("paid", "Short lived");
		const existing = await createPersonalSave("paid", {
			entryId: entry(),
			collectionIds: [folder._id],
		});
		const [deleted] = await Promise.all([
			deletePersonalCollection("paid", folder._id),
			...Array.from({ length: 10 }, () =>
				createPersonalSave("paid", {
					entryId: entry(),
					collectionIds: [folder._id],
				}).catch(() => null)
			),
			updatePersonalSave("paid", existing._id, {
				collectionIds: [folder._id],
			}).catch(() => null),
		]);

		expect(deleted).not.toBeNull();
		expect(
			saves.filter((row) =>
				(row.collectionIds as string[]).includes(folder._id)
			)
		).toHaveLength(0);
	});

	it("scopes updates, deletes and folder deletes to the owner", async () => {
		paidUsers.add("owner");
		const folder = await createPersonalCollection("owner", "Mine");
		const save = await createPersonalSave("owner", {
			entryId: entry(),
			collectionIds: [folder._id],
		});

		expect(
			await updatePersonalSave("intruder", save._id, { note: "taken" })
		).toBeNull();
		expect(
			await deletePersonalSave("intruder", { saveId: save._id })
		).toBeNull();
		expect(await deletePersonalCollection("intruder", folder._id)).toBeNull();
		expect(personalSaves("owner")[0]).toMatchObject({
			collectionIds: [folder._id],
		});
		expect(personalSaves("owner")[0].note).toBeUndefined();
		expect(foldersOf("owner")).toHaveLength(1);
	});
});
