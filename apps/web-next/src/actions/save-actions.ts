"use server";

import { getServerSession } from "@/src/lib/auth-server";

async function requireSession() {
	const session = await getServerSession();
	if (!session?.user) {
		throw new Error("Unauthorized");
	}
	return session;
}

export async function fetchSaveStatus(entryId: string): Promise<{
	saved: boolean;
	saveId: string | null;
	collectionIds: string[];
}> {
	const session = await getServerSession();
	if (!session) {
		return { saved: false, saveId: null, collectionIds: [] };
	}
	const { connectMongo, Save } = await import("@updatenight/db");
	await connectMongo();
	const saveQuery = await Save.findOne({
		userId: session.user.id,
		entryId,
	}).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const save = saveQuery as any;
	return {
		saved: !!save,
		saveId: save?._id?.toString() ?? null,
		collectionIds: (save?.collectionIds ?? []).map(
			(id: { toString(): string }) => id.toString()
		) as string[],
	};
}

export async function toggleSave(data: {
	entryId: string;
	action: "save" | "unsave";
	saveId?: string;
	collectionIds?: string[];
}): Promise<{
	saved: boolean;
	saveId: string | null;
	collectionIds: string[];
}> {
	const session = await getServerSession();
	if (!session) {
		return { saved: false, saveId: null, collectionIds: [] };
	}
	const { connectMongo, Save } = await import("@updatenight/db");
	await connectMongo();
	if (data.action === "save") {
		try {
			const save = await Save.create({
				userId: session.user.id,
				entryId: data.entryId,
				collectionIds: data.collectionIds ?? [],
			});
			return {
				saved: true,
				saveId: save._id.toString(),
				collectionIds: (save.collectionIds ?? []).map(
					(id: { toString(): string }) => id.toString()
				) as string[],
			};
		} catch {
			const existingQuery = await Save.findOne({
				userId: session.user.id,
				entryId: data.entryId,
			}).lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
			const existing = existingQuery as any;
			return {
				saved: true,
				saveId: existing?._id?.toString() ?? null,
				collectionIds: (existing?.collectionIds ?? []).map(
					(id: { toString(): string }) => id.toString()
				) as string[],
			};
		}
	}
	if (data.saveId) {
		await Save.findByIdAndDelete(data.saveId);
	} else {
		await Save.findOneAndDelete({
			userId: session.user.id,
			entryId: data.entryId,
		});
	}
	return { saved: false, saveId: null, collectionIds: [] };
}

export async function updateSaveCollections(data: {
	saveId: string;
	collectionIds: string[];
}): Promise<{ ok: boolean }> {
	const session = await getServerSession();
	if (!session) {
		return { ok: false };
	}
	const { connectMongo, Save } = await import("@updatenight/db");
	await connectMongo();
	await Save.findOneAndUpdate(
		{ _id: data.saveId, userId: session.user.id },
		{ collectionIds: data.collectionIds }
	);
	return { ok: true };
}

export async function listCollections(): Promise<{
	collections: { _id: string; name: string }[];
}> {
	const session = await getServerSession();
	if (!session) {
		return { collections: [] };
	}
	const { connectMongo, Collection } = await import("@updatenight/db");
	await connectMongo();
	const colsQuery = await Collection.find({ userId: session.user.id })
		.sort({ createdAt: -1 })
		.lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const cols = colsQuery as any[];
	return {
		collections: cols.map((c) => ({
			_id: c._id.toString(),
			name: c.name as string,
		})),
	};
}

export async function createCollection(data: {
	name: string;
}): Promise<{ collection: { _id: string; name: string } | null }> {
	const session = await requireSession();
	const { connectMongo, Collection } = await import("@updatenight/db");
	await connectMongo();
	const col = await Collection.create({
		userId: session.user.id,
		name: data.name.trim().slice(0, 100),
	});
	return {
		collection: { _id: col._id.toString(), name: col.name as string },
	};
}

export async function deleteCollection(data: {
	collectionId: string;
}): Promise<{ ok: boolean }> {
	const session = await requireSession();
	const { connectMongo, Collection, Save } = await import("@updatenight/db");
	await connectMongo();
	await Collection.findOneAndDelete({
		_id: data.collectionId,
		userId: session.user.id,
	});
	await Save.updateMany(
		{ userId: session.user.id },
		{ $pull: { collectionIds: data.collectionId } }
	);
	return { ok: true };
}
