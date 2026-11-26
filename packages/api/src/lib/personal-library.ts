import { QUOTAS } from "@updatenight/config";
import type { ClientSession, mongo } from "mongoose";
import { z } from "zod";

const id = z
	.string()
	.regex(/^[a-fA-F0-9]{24}$/)
	.transform((value) => value.toLowerCase());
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
// ended loses paid library features as well as paid quotas.
async function userTier(userId: string): Promise<string> {
	const { connectMongo } = await import("@updatenight/db");
	await connectMongo();
	const { getUserTier } = await import("./quota.ts");
	return getUserTier(userId);
}

// A standalone mongod refuses the first statement of a transaction with this
// code and message. Replica sets and mongos accept transactions.
const TRANSACTIONS_UNSUPPORTED_CODE = 20;
const TRANSACTIONS_UNSUPPORTED_MESSAGE =
	"Transaction numbers are only allowed on a replica set member or mongos";
const DUPLICATE_KEY_CODE = 11_000;

// null until the first library write shows what the deployment supports. The
// answer is kept for the life of the process.
let transactionsSupported: boolean | null = null;
let freeSaveSlotIndex: Promise<unknown> | null = null;

function transactionsUnsupported(error: unknown): boolean {
	const { code, message } = (error ?? {}) as {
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
	const { code, keyPattern } = (error ?? {}) as {
		code?: unknown;
		keyPattern?: Record<string, unknown>;
	};
	return code === DUPLICATE_KEY_CODE ? (keyPattern ?? {}) : null;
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
// - the free save cap: the unique index on (userId, freeSaveSlot), see
//   createFreeSaveInSlot
// - ownership: every update and delete filters on userId in the same write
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

// The cap rests on the unique slot index, so it is built before the first
// slot is used instead of trusting that the model's automatic build ran.
async function freeSaveSlotIndexReady(): Promise<void> {
	const { Save } = await import("@updatenight/db");
	const index = Save.schema
		.indexes()
		.find(([fields]) => "freeSaveSlot" in fields);
	if (!index) {
		throw new Error("The Save model has no free save slot index");
	}
	await Save.collection.createIndex(
		index[0] as mongo.IndexSpecification,
		index[1] as mongo.CreateIndexesOptions
	);
}

// Tries each free save slot in turn. A duplicate key on the slot index means
// another save holds that slot. When every slot is held the cap is reached.
async function inFreeSaveSlot<T>(
	write: (slot: number) => Promise<T>
): Promise<T> {
	for (let slot = 0; slot < QUOTAS.freeSaveMax; slot++) {
		try {
			return await write(slot);
		} catch (error) {
			if (duplicateKey(error)?.freeSaveSlot === undefined) {
				throw error;
			}
		}
	}
	throw new LibraryLimitError("Save limit reached");
}

// The free save cap on a server without transactions. Every personal save of
// a free user holds one slot from 0 to freeSaveMax - 1, and the unique index
// on (userId, freeSaveSlot) lets one save hold each slot. Taking the slot and
// writing the save is a single insert, so concurrent saves cannot pass the
// cap, and deleting a save frees its slot with no counter to keep in step.
async function createFreeSaveInSlot(
	userId: string,
	document: { entryId: string } & Record<string, unknown>
) {
	const { Save } = await import("@updatenight/db");
	freeSaveSlotIndex ??= freeSaveSlotIndexReady().catch((error: unknown) => {
		freeSaveSlotIndex = null;
		throw error;
	});
	await freeSaveSlotIndex;
	const personal = { userId, organizationId: null };
	// Saves made on a paid plan, in a transaction or before slots existed hold
	// no slot yet. They count toward the cap, so each takes a slot first. If
	// the slots run out, the user is at or over the cap.
	const unslotted: { _id: unknown }[] = await Save.find(
		{ ...personal, freeSaveSlot: { $exists: false } },
		{ _id: 1 }
	)
		.sort({ createdAt: 1 })
		.limit(QUOTAS.freeSaveMax + 1)
		.lean();
	for (const save of unslotted) {
		await inFreeSaveSlot((slot) =>
			Save.updateOne(
				{ _id: save._id, ...personal, freeSaveSlot: { $exists: false } },
				{ $set: { freeSaveSlot: slot } },
				{ timestamps: false }
			)
		);
	}
	return await inFreeSaveSlot(async (slot) => {
		try {
			const [save] = await Save.create([{ ...document, freeSaveSlot: slot }]);
			return save;
		} catch (error) {
			// A duplicate on another index than the slot index can be a lost
			// race for the same entry: answer with the save that won.
			const key = duplicateKey(error);
			const winner =
				key && key.freeSaveSlot === undefined
					? await Save.findOne({ ...personal, entryId: document.entryId })
					: null;
			if (winner) {
				return winner;
			}
			throw error;
		}
	});
}

export async function createPersonalSave(
	userId: string,
	input: z.input<typeof personalSaveInput>
) {
	const body = personalSaveInput.parse(input);
	const tier = await userTier(userId);
	return await mutate(userId, async (session) => {
		const { Save } = await import("@updatenight/db");
		const personal = { userId, entryId: body.entryId, organizationId: null };
		const existing = await Save.findOne(personal).session(session);
		if (existing) {
			return existing;
		}
		if (tier === "free" && !session) {
			return createFreeSaveInSlot(userId, {
				userId,
				...body,
				collectionIds: [],
				organizationId: null,
			});
		}
		if (
			tier === "free" &&
			(await Save.countDocuments({ userId, organizationId: null }).session(
				session
			)) >= QUOTAS.freeSaveMax
		) {
			throw new LibraryLimitError("Save limit reached");
		}
		const ids =
			tier === "free"
				? []
				: await collectionIds(userId, body.collectionIds, session);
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
	const tier = await userTier(userId);
	return await mutate(userId, async (session) => {
		const { Save } = await import("@updatenight/db");
		if (body.collectionIds !== undefined) {
			if (tier === "free") {
				body.collectionIds = undefined;
			} else {
				body.collectionIds = await collectionIds(
					userId,
					body.collectionIds,
					session
				);
			}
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
	const normalized = z.string().trim().min(1).max(100).parse(name);
	if ((await userTier(userId)) === "free") {
		throw new LibraryLimitError("Folders are a Pro feature");
	}
	const { connectMongo, Collection } = await import("@updatenight/db");
	await connectMongo();
	return Collection.create({ userId, name: normalized });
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
