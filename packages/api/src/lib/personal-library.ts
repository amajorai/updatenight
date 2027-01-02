import { QUOTAS } from "@updatenight/config";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { ClientSession, mongo } from "mongoose";
import { z } from "zod";
import { connectedDb } from "./connected-db.ts";

const id = z
	.string()
	.regex(/^[a-fA-F0-9]{24}$/)
	.transform((value) => value.toLowerCase());
const folderName = z.string().trim().min(1).max(100);
/** The path of one save or one folder. */
export const personalItemParam = z.object({ id });
/** The path or the query that names one saved entry. */
export const personalEntryParam = z.object({ entryId: id });
export const personalFolderInput = z.object({ name: folderName });
export const personalSaveInput = z.object({
	entryId: id,
	tags: z.array(z.string().max(100)).max(100).default([]),
	note: z.string().max(4096).optional(),
	collectionIds: z.array(id).max(100).default([]),
});
export const personalSaveUpdate = z.object({
	tags: z.array(z.string().max(100)).max(100).optional(),
	note: z.string().max(4096).optional(),
	collectionIds: z.array(id).max(100).optional(),
});
export class LibraryLimitError extends Error {}

// The tier resolution of chat and search, so a subscription whose period has
// ended is held to the free folder limit as well as to the free quotas.
async function userTier(userId: string): Promise<string> {
	await connectedDb();
	const { getUserTier } = await import("./quota.ts");
	return getUserTier(userId);
}

// A standalone mongod refuses the first statement of a transaction with this
// code and message. Replica sets and mongos accept transactions.
const TRANSACTIONS_UNSUPPORTED_CODE = 20;
const TRANSACTIONS_UNSUPPORTED_MESSAGE =
	"Transaction numbers are only allowed on a replica set member or mongos";

// null until the first library write shows what the deployment supports. The
// answer is kept for the life of the process.
let transactionsSupported: boolean | null = null;
let freeFolderSlotIndex: Promise<unknown> | null = null;

// The MongoDB driver (since 7) hides that answer behind an error of its own
// about retryable writes, without a code, and keeps it as originalError.
function transactionsUnsupported(error: unknown): boolean {
	const { originalError } = (error ?? {}) as { originalError?: unknown };
	const { code, message } = (originalError ?? error ?? {}) as {
		code?: unknown;
		message?: unknown;
	};
	return (
		code === TRANSACTIONS_UNSUPPORTED_CODE &&
		typeof message === "string" &&
		message.includes(TRANSACTIONS_UNSUPPORTED_MESSAGE)
	);
}

// The key pattern of the unique index a write ran into, or null when the
// error is not a duplicate key error.
function duplicateKey(error: unknown): Record<string, unknown> | null {
	if (!isDuplicateKeyError(error)) {
		return null;
	}
	const { keyPattern } = error as { keyPattern?: Record<string, unknown> };
	return keyPattern ?? {};
}

// Mongoose options for a write that may or may not run in a transaction.
function inSession(session: ClientSession | null): { session?: ClientSession } {
	return session ? { session } : {};
}

// Serialize each user's personal-library mutations within the Mongo transaction.
// Both HTTP and TanStack callers share this boundary, including deletions.
async function inTransaction<T>(
	userId: string,
	operation: (session: ClientSession) => Promise<T>
): Promise<T> {
	const { connectMongo } = await import("@updatenight/db");
	const mongo = await connectMongo();
	const locks = mongo.connection
		.getClient()
		.db()
		.collection<{ _id: string; revision: number }>("personal_library_writes");
	await locks.updateOne(
		{ _id: userId },
		{ $setOnInsert: { revision: 0 } },
		{ upsert: true }
	);
	const session = await mongo.startSession();
	try {
		const result = await session.withTransaction(async () => {
			await locks.updateOne(
				{ _id: userId },
				{ $inc: { revision: 1 } },
				{ session }
			);
			return operation(session);
		});
		if (result === undefined) {
			throw new Error("Library transaction did not commit");
		}
		return result;
	} finally {
		await session.endSession();
	}
}

// Every library write goes through here. Where the deployment has
// transactions the operation runs in one and gets its session. A standalone
// mongod has none, so there the operation gets a null session and keeps each
// limit with a single conditional write instead of isolation:
// - one personal save per entry: the unique index on (userId, entryId)
// - ownership: every update and delete filters on userId in the same write
// Saves are not limited in number on any plan. The folder limit of free
// accounts does not need a transaction either, see createFreeFolderInSlot.
async function mutate<T>(
	userId: string,
	operation: (session: ClientSession | null) => Promise<T>
): Promise<T> {
	if (transactionsSupported !== false) {
		try {
			const result = await inTransaction(userId, operation);
			transactionsSupported = true;
			return result;
		} catch (error) {
			// The refusal answers the first statement of the transaction, so
			// the operation has not written anything yet.
			if (transactionsSupported || !transactionsUnsupported(error)) {
				throw error;
			}
			transactionsSupported = false;
		}
	}
	return operation(null);
}

async function collectionIds(
	userId: string,
	values: string[],
	session: ClientSession | null
): Promise<string[]> {
	const ids = [...new Set(values)];
	if (ids.length) {
		const { Collection } = await import("@updatenight/db");
		if (
			(await Collection.countDocuments({ _id: { $in: ids }, userId }).session(
				session
			)) !== ids.length
		) {
			throw new LibraryLimitError("Collection not found");
		}
	}
	return ids;
}

// Without a transaction a folder can be deleted between the ownership check
// and the write of a save. A folder delete pulls its id from the saves after
// the folder is gone, so a second look after the write covers every order of
// the two: a folder that is still there will be pulled by its own delete, and
// one that is gone is pulled here.
async function withoutDeletedCollections(
	userId: string,
	save: { _id: unknown; collectionIds?: unknown[] }
) {
	const ids = (save.collectionIds ?? []).map(String);
	if (!ids.length) {
		return save;
	}
	const { Collection, Save } = await import("@updatenight/db");
	const owned: { _id: unknown }[] = await Collection.find(
		{ _id: { $in: ids }, userId },
		{ _id: 1 }
	).lean();
	const kept = new Set(owned.map((folder) => String(folder._id)));
	const deleted = ids.filter((folderId) => !kept.has(folderId));
	if (!deleted.length) {
		return save;
	}
	const pulled = await Save.findOneAndUpdate(
		{ _id: save._id, userId, organizationId: null },
		{ $pull: { collectionIds: { $in: deleted } } },
		{ new: true }
	);
	return pulled ?? save;
}

// The folder limit rests on the unique slot index, so it is built before the
// first slot is used instead of trusting that the automatic build ran.
async function freeFolderSlotIndexReady(): Promise<void> {
	const { Collection } = await import("@updatenight/db");
	const index = Collection.schema
		.indexes()
		.find(([fields]) => "freeFolderSlot" in fields);
	if (!index) {
		throw new Error("The Collection model has no free folder slot index");
	}
	await Collection.collection.createIndex(
		index[0] as mongo.IndexSpecification,
		index[1] as mongo.CreateIndexesOptions
	);
}

// Tries each free folder slot in turn. A duplicate key on the slot index
// means another folder holds that slot. When every slot is held the limit is
// reached.
async function inFreeFolderSlot<T>(
	write: (slot: number) => Promise<T>
): Promise<T> {
	for (let slot = 0; slot < QUOTAS.freeFolderMax; slot++) {
		try {
			return await write(slot);
		} catch (error) {
			if (duplicateKey(error)?.freeFolderSlot === undefined) {
				throw error;
			}
		}
	}
	throw new LibraryLimitError("Folder limit reached");
}

// The folder limit of free accounts. Every folder of a free user holds one
// slot from 0 to freeFolderMax - 1, and the unique index on
// (userId, freeFolderSlot) lets one folder hold each slot. Taking the slot
// and writing the folder is a single insert, so concurrent requests cannot
// pass the limit on any MongoDB deployment, and deleting a folder frees its
// slot with no counter to keep in step.
async function createFreeFolderInSlot(userId: string, name: string) {
	const { Collection } = await import("@updatenight/db");
	freeFolderSlotIndex ??= freeFolderSlotIndexReady().catch((error: unknown) => {
		freeFolderSlotIndex = null;
		throw error;
	});
	await freeFolderSlotIndex;
	// Folders made on a paid plan hold no slot yet. They count toward the
	// limit, so each takes a slot first. If the slots run out, the user is at
	// or over the limit and keeps the folders there are.
	const unslotted: { _id: unknown }[] = await Collection.find(
		{ userId, freeFolderSlot: { $exists: false } },
		{ _id: 1 }
	)
		.sort({ createdAt: 1 })
		.limit(QUOTAS.freeFolderMax + 1)
		.lean();
	for (const folder of unslotted) {
		await inFreeFolderSlot((slot) =>
			Collection.updateOne(
				{ _id: folder._id, userId, freeFolderSlot: { $exists: false } },
				{ $set: { freeFolderSlot: slot } },
				{ timestamps: false }
			)
		);
	}
	return await inFreeFolderSlot((slot) =>
		Collection.create({ userId, name, freeFolderSlot: slot })
	);
}

export async function createPersonalSave(
	userId: string,
	input: z.input<typeof personalSaveInput>
) {
	const body = personalSaveInput.parse(input);
	return await mutate(userId, async (session) => {
		const { Save } = await import("@updatenight/db");
		const personal = { userId, entryId: body.entryId, organizationId: null };
		const existing = await Save.findOne(personal).session(session);
		if (existing) {
			return existing;
		}
		// A save can only go into folders of the same user, on every plan.
		const ids = await collectionIds(userId, body.collectionIds, session);
		const document = {
			userId,
			...body,
			collectionIds: ids,
			organizationId: null,
		};
		if (session) {
			const [save] = await Save.create([document], { session });
			return save;
		}
		try {
			const [save] = await Save.create([document]);
			return await withoutDeletedCollections(userId, save);
		} catch (error) {
			// Lost a race for the same entry: answer with the save that won.
			const winner = duplicateKey(error) ? await Save.findOne(personal) : null;
			if (winner) {
				return winner;
			}
			throw error;
		}
	});
}

export async function updatePersonalSave(
	userId: string,
	saveId: string,
	input: z.input<typeof personalSaveUpdate>
) {
	const body = personalSaveUpdate.parse(input);
	return await mutate(userId, async (session) => {
		const { Save } = await import("@updatenight/db");
		if (body.collectionIds !== undefined) {
			body.collectionIds = await collectionIds(
				userId,
				body.collectionIds,
				session
			);
		}
		const save = await Save.findOneAndUpdate(
			{ _id: id.parse(saveId), userId, organizationId: null },
			body,
			{ new: true, ...inSession(session) }
		);
		return save && !session ? withoutDeletedCollections(userId, save) : save;
	});
}

export async function deletePersonalSave(
	userId: string,
	target: { saveId: string } | { entryId: string }
) {
	return await mutate(userId, async (session) => {
		const { Save } = await import("@updatenight/db");
		return Save.findOneAndDelete(
			{
				userId,
				organizationId: null,
				...("saveId" in target
					? { _id: id.parse(target.saveId) }
					: { entryId: id.parse(target.entryId) }),
			},
			inSession(session)
		);
	});
}

export async function createPersonalCollection(userId: string, name: string) {
	const normalized = folderName.parse(name);
	// Free accounts hold up to QUOTAS.freeFolderMax folders. Any plan that is
	// not a running paid plan resolves to free, so it is limited too.
	if ((await userTier(userId)) === "free") {
		return createFreeFolderInSlot(userId, normalized);
	}
	const { Collection } = await connectedDb();
	return Collection.create({ userId, name: normalized });
}

/** Renames a folder; null when the person has no such folder. */
export async function renamePersonalCollection(
	userId: string,
	collectionId: string,
	name: string
) {
	const { Collection } = await connectedDb();
	return Collection.findOneAndUpdate(
		{ _id: id.parse(collectionId), userId },
		{ $set: { name: folderName.parse(name) } },
		{ new: true }
	);
}

export async function deletePersonalCollection(
	userId: string,
	collectionId: string
) {
	const normalized = id.parse(collectionId);
	return await mutate(userId, async (session) => {
		const { Collection, Save } = await import("@updatenight/db");
		const deleted = await Collection.findOneAndDelete(
			{ _id: normalized, userId },
			inSession(session)
		);
		// Without a transaction a stop between the two writes would leave the
		// id on saves, so there a repeated delete pulls it again. The pull only
		// reaches the caller's own saves.
		if (deleted || !session) {
			await Save.updateMany(
				{ userId, organizationId: null },
				{ $pull: { collectionIds: normalized } },
				inSession(session)
			);
		}
		return deleted;
	});
}
