import { apiDelete, apiGet, apiPatch, apiPost } from "@/src/lib/api";
import { isOfflineError } from "@/src/lib/api-error";
import { folderNamed } from "@/src/lib/folder-names";

/** "removed": the entry was saved, and is taken out of Saved somewhere else. */
export type SaveFailure =
	| "limit"
	| "offline"
	| "removed"
	| "sign-in"
	| "unavailable";

function classifySaveFailure(error: unknown): SaveFailure {
	if (isOfflineError(error)) {
		return "offline";
	}
	const message = error instanceof Error ? error.message : "";
	if (message.includes("API error 401")) {
		return "sign-in";
	}
	if (message.includes("API error 402")) {
		return "limit";
	}
	return "unavailable";
}

/** How the server holds an entry; with `error`, it could not be asked. */
export interface SaveStatusAnswer {
	collectionIds: string[];
	error?: SaveFailure;
	saved: boolean;
	saveId: string | null;
}

export async function fetchSaveStatus(
	entryId: string
): Promise<SaveStatusAnswer> {
	try {
		const status = await apiGet<{
			saved: boolean;
			saveId?: string | null;
			collectionIds?: string[];
		}>(`/api/library/saves/check?entryId=${encodeURIComponent(entryId)}`);
		return {
			saved: status.saved,
			saveId: status.saveId ?? null,
			collectionIds: status.collectionIds ?? [],
		};
	} catch (error) {
		return {
			saved: false,
			saveId: null,
			collectionIds: [],
			error: classifySaveFailure(error),
		};
	}
}

/**
 * What is wrong with an entry that this page shows as saved: the person is
 * signed out, it is no longer saved, or the server could not be asked. Null
 * when it is still saved.
 */
export function savedEntryProblem(
	status: SaveStatusAnswer
): SaveFailure | null {
	return status.error ?? (status.saved ? null : "removed");
}

export async function toggleSave(data: {
	entryId: string;
	action: "save" | "unsave";
	saveId?: string;
	collectionIds?: string[];
}): Promise<SaveStatusAnswer> {
	try {
		if (data.action === "save") {
			const save = await apiPost<{ _id?: string; collectionIds?: string[] }>(
				"/api/library/saves",
				{ entryId: data.entryId, collectionIds: data.collectionIds }
			);
			return {
				saved: true,
				saveId: save._id ?? null,
				collectionIds: (save.collectionIds ?? []) as string[],
			};
		}
		// A save that was made offline and synced later has no id on this page
		// yet: remove it by its entry.
		await apiDelete(
			data.saveId
				? `/api/library/saves/${encodeURIComponent(data.saveId)}`
				: `/api/library/saves/by-entry/${encodeURIComponent(data.entryId)}`
		);
		return { saved: false, saveId: null, collectionIds: [] };
	} catch (error) {
		return {
			saved: data.action === "unsave",
			saveId: data.action === "unsave" ? (data.saveId ?? null) : null,
			collectionIds: [],
			error: classifySaveFailure(error),
		};
	}
}

export async function updateSaveCollections(data: {
	saveId: string;
	collectionIds: string[];
}): Promise<{ ok: boolean }> {
	try {
		await apiPatch(`/api/library/saves/${encodeURIComponent(data.saveId)}`, {
			collectionIds: data.collectionIds,
		});
		return { ok: true };
	} catch {
		return { ok: false };
	}
}

/** The folders of the person, or null when they could not be read. */
export async function listCollections(): Promise<{
	collections: { _id: string; name: string }[] | null;
}> {
	try {
		const data = await apiGet<{ _id: string; name: string }[]>(
			"/api/library/collections"
		);
		return { collections: data };
	} catch {
		return { collections: null };
	}
}

/**
 * Makes a folder, or answers with the one that has this name already, so a
 * second try after a lost answer makes no second folder. `error` is
 * "limit" when the plan has no folder left.
 */
export async function createCollection(data: { name: string }): Promise<{
	collection: { _id: string; name: string } | null;
	error?: SaveFailure;
}> {
	try {
		const { collections } = await listCollections();
		const existing = folderNamed(collections, data.name);
		if (existing) {
			return { collection: existing };
		}
		const col = await apiPost<{ _id: string; name: string }>(
			"/api/library/collections",
			{ name: data.name }
		);
		return { collection: col };
	} catch (error) {
		return { collection: null, error: classifySaveFailure(error) };
	}
}

export async function renameCollection(data: {
	collectionId: string;
	name: string;
}): Promise<{ ok: boolean }> {
	try {
		await apiPatch(
			`/api/library/collections/${encodeURIComponent(data.collectionId)}`,
			{ name: data.name }
		);
		return { ok: true };
	} catch {
		return { ok: false };
	}
}

export async function deleteCollection(data: {
	collectionId: string;
}): Promise<{ ok: boolean }> {
	try {
		await apiDelete(
			`/api/library/collections/${encodeURIComponent(data.collectionId)}`
		);
		return { ok: true };
	} catch {
		return { ok: false };
	}
}
