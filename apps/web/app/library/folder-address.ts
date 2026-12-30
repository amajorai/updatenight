import type { CollectionItem } from "./types";

/** The saves that are in no folder; also how the address names them. */
export const UNSORTED = "unsorted";

const NAME = "folder";

/**
 * The folder the address asks for, or null for all saves: also when that
 * folder was deleted, or nothing is left without a folder.
 */
export function chosenFolder(
	params: { get: (name: string) => string | null },
	folders: readonly CollectionItem[],
	unsorted: readonly unknown[]
): string | null {
	const id = params.get(NAME);
	if (id === UNSORTED) {
		return unsorted.length > 0 ? id : null;
	}
	return folders.some((folder) => folder._id === id) ? id : null;
}

/** The address of Saved with this folder chosen; null is all saves. */
export function folderHref(folder: string | null): string {
	return folder
		? `/library?${new URLSearchParams({ [NAME]: folder })}`
		: "/library";
}
