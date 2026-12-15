import { apiFetch, BASE, type Entry, jsonOrThrow } from "./api";

/** A save as GET /api/library answers it: the entry is filled in. */
export interface LibrarySave {
	_id: string;
	createdAt: string;
	/** Null when the saved entry is gone from the catalog. */
	entryId: Entry | null;
	note?: string;
	tags?: string[];
}

/** A save whose entry is still in the catalog. */
export interface SavedEntry {
	entry: Entry;
	saveId: string;
	savedAt: string;
}

/** The saves of a library answer, newest first, without gone entries. */
export function savedEntries(saves: readonly LibrarySave[]): SavedEntry[] {
	const rows: SavedEntry[] = [];
	for (const save of saves) {
		if (save.entryId && typeof save.entryId === "object") {
			rows.push({
				entry: save.entryId,
				saveId: save._id,
				savedAt: save.createdAt,
			});
		}
	}
	return rows;
}

/** The signed-in person's saved entries, newest first. */
export async function getSavedEntries(): Promise<SavedEntry[]> {
	const saves = await jsonOrThrow<LibrarySave[]>(
		await apiFetch(`${BASE}/api/library`),
	);
	return savedEntries(Array.isArray(saves) ? saves : []);
}

/** Whether the signed-in person saved an entry. */
export async function isEntrySaved(entryId: string): Promise<boolean> {
	const url = new URL(`${BASE}/api/library/saves/check`);
	url.searchParams.set("entryId", entryId);
	const body = await jsonOrThrow<{ saved: boolean }>(
		await apiFetch(url.toString()),
	);
	return body.saved === true;
}

/** Saves an entry to the library. */
export async function saveEntry(entryId: string): Promise<void> {
	await jsonOrThrow(
		await apiFetch(`${BASE}/api/library/saves`, {
			method: "POST",
			body: JSON.stringify({ entryId, tags: [], collectionIds: [] }),
		}),
	);
}

/** Takes an entry out of the library. */
export async function unsaveEntry(entryId: string): Promise<void> {
	await jsonOrThrow(
		await apiFetch(
			`${BASE}/api/library/saves/by-entry/${encodeURIComponent(entryId)}`,
			{ method: "DELETE" },
		),
	);
}
