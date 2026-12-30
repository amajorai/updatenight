import { connectedDb } from "./connected-db.ts";

/** As many entries as one check answers about: more than a page of cards. */
export const MAX_SAVE_STATES = 60;
/** Room for that many ids, their commas and a few spaces. */
export const MAX_SAVE_STATES_QUERY = 2000;

const ENTRY_ID = /^[a-f\d]{24}$/;

/** What a save button needs to know about an entry the person saved. */
export interface SaveState {
	collectionIds: string[];
	entryId: string;
	saveId: string;
}

interface SaveRow {
	_id: { toString: () => string };
	collectionIds?: { toString: () => string }[];
	entryId: { toString: () => string };
}

/** "<id>,<id>" into the entries it names: no doubles, wrong ones left out. */
export function parseEntryIds(value: string): string[] {
	const ids = value.split(",").map((id) => id.trim().toLowerCase());
	return [...new Set(ids.filter((id) => ENTRY_ID.test(id)))].slice(
		0,
		MAX_SAVE_STATES
	);
}

/** The folders of a save, as ids. */
export function folderIds(save: Pick<SaveRow, "collectionIds">): string[] {
	return (save.collectionIds ?? []).map((id) => id.toString());
}

/**
 * Which of these entries a person saved, read with one query. The entries
 * that are not saved are left out of the answer.
 */
export async function personalSaveStates(
	userId: string,
	entryIds: string[]
): Promise<SaveState[]> {
	if (entryIds.length === 0) {
		return [];
	}
	await connectedDb();
	const { Save } = await import("@updatenight/db");
	const saves = (await Save.find({
		userId,
		organizationId: null,
		entryId: { $in: entryIds },
	})
		.select("entryId collectionIds")
		.lean()) as unknown as SaveRow[];
	return saves.map((save) => ({
		collectionIds: folderIds(save),
		entryId: save.entryId.toString(),
		saveId: save._id.toString(),
	}));
}
