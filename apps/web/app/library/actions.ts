"use server";

import {
	type ActionResult,
	errorMessage,
	forgetKeptPages,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";
import type { CollectionItem } from "./types";

/** Makes a folder. "limit": the plan has no folder left. */
export async function createCollectionAction(
	name: string
): Promise<
	| { collection: CollectionItem; error?: undefined }
	| { collection?: undefined; error: "limit" | "unavailable" }
> {
	try {
		const col = await sendJson<{ _id: string; name: string }>(
			"/api/library/collections",
			"POST",
			{ name }
		);
		forgetKeptPages();
		return { collection: { _id: col._id, name: col.name } };
	} catch (error) {
		return {
			error: errorMessage(error, "").includes("API error 402")
				? "limit"
				: "unavailable",
		};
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
