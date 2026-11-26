import { QUOTAS } from "@updatenight/config";
import type { ClientSession } from "mongoose";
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

// Serialize each user's personal-library mutations within the Mongo transaction.
// Both HTTP and TanStack callers share this boundary, including deletions.
async function mutate<T>(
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

async function collectionIds(
	userId: string,
	values: string[],
	session: ClientSession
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

export async function createPersonalSave(
	userId: string,
	input: z.input<typeof personalSaveInput>
) {
	const body = personalSaveInput.parse(input);
	const tier = await userTier(userId);
	return await mutate(userId, async (session) => {
		const { Save } = await import("@updatenight/db");
		const existing = await Save.findOne({
			userId,
			entryId: body.entryId,
			organizationId: null,
		}).session(session);
		if (existing) {
			return existing;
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
		const [save] = await Save.create(
			[{ userId, ...body, collectionIds: ids, organizationId: null }],
			{ session }
		);
		return save;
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
		return Save.findOneAndUpdate(
			{ _id: id.parse(saveId), userId, organizationId: null },
			body,
			{ new: true, session }
		);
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
			{ session }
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
			{ session }
		);
		if (deleted) {
			await Save.updateMany(
				{ userId, organizationId: null },
				{ $pull: { collectionIds: normalized } },
				{ session }
			);
		}
		return deleted;
	});
}
