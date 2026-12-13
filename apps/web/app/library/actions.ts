"use server";

import {
	type ActionResult,
	forgetKeptPages,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";
import type { CollectionItem } from "./types";

export async function createCollectionAction(
	name: string
): Promise<CollectionItem | null> {
	try {
		const col = await sendJson<{ _id: string; name: string }>(
			"/api/library/collections",
			"POST",
			{ name }
		);
		forgetKeptPages();
		return { _id: col._id, name: col.name };
	} catch {
		return null;
	}
}

export async function deleteCollectionAction(
	collectionId: string
): Promise<ActionResult> {
	return await runAction("Folder deletion failed.", () =>
		serverFetch(
			`/api/library/collections/${encodeURIComponent(collectionId)}`,
			{ method: "DELETE" }
		)
	);
}
