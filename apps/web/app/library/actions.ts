"use server";

import { getServerSession } from "@/src/lib/auth-server";
import type { CollectionItem } from "./types";

async function requireSession() {
	const session = await getServerSession();
	if (!session?.user) {
		throw new Error("Unauthorized");
	}
	return session;
}

export async function createCollectionAction(
	name: string
): Promise<CollectionItem | null> {
	const session = await requireSession();
	const { connectMongo, Collection } = await import("@updatenight/db");
	await connectMongo();
	const col = await Collection.create({
		userId: session.user.id,
		name: name.trim().slice(0, 100),
	});
	return { _id: col._id.toString(), name: col.name as string };
}

export async function deleteCollectionAction(
	collectionId: string
): Promise<void> {
	const session = await requireSession();
	const { connectMongo, Collection, Save } = await import("@updatenight/db");
	await connectMongo();
	await Collection.findOneAndDelete({
		_id: collectionId,
		userId: session.user.id,
	});
	await Save.updateMany(
		{ userId: session.user.id },
		{ $pull: { collectionIds: collectionId } }
	);
}
