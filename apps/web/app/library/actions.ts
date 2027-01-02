"use server";

import { folderNamed } from "@/src/lib/folder-names";
import {
	type ActionResult,
	errorMessage,
	fetchListOrEmpty,
	forgetKeptPages,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";
import type { CollectionItem } from "./types";

/**
 * Makes a folder, or answers with the one that has this name already, so a
 * second try after a lost answer makes no second folder. "limit": the plan
 * has no folder left.
 */
export async function createCollectionAction(
	name: string
): Promise<
	| { collection: CollectionItem; error?: undefined }
	| { collection?: undefined; error: "limit" | "unavailable" }
> {
	try {
		const path = "/api/library/collections";
		const col =
			folderNamed(await fetchListOrEmpty<CollectionItem>(path), name) ??
			(await sendJson<CollectionItem>(path, "POST", { name }));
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

export async function renameCollectionAction(
	collectionId: string,
	name: string
): Promise<ActionResult> {
	return await runAction("The folder was not renamed.", () =>
		sendJson(
			`/api/library/collections/${encodeURIComponent(collectionId)}`,
			"PATCH",
			{ name }
		)
	);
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
