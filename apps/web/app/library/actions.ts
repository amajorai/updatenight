"use server";

import { serverFetch } from "@/src/lib/server-api";
import type { CollectionItem } from "./types";

export async function createCollectionAction(
	name: string
): Promise<CollectionItem | null> {
	try {
		const col = await serverFetch<{ _id: string; name: string }>(
			"/api/library/collections",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name }),
			}
		);
		return { _id: col._id, name: col.name };
	} catch {
		return null;
	}
}

export async function deleteCollectionAction(
	collectionId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(
			`/api/library/collections/${encodeURIComponent(collectionId)}`,
			{
				method: "DELETE",
			}
		);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Folder deletion failed.",
		};
	}
}
