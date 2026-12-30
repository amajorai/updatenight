interface Folder {
	_id: string;
	name: string;
}

/**
 * The folder that has this name already, or null. Making a folder looks here
 * first: when the answer to an earlier try was lost, trying again gives the
 * folder that try made and not a second one with the same name.
 */
export function folderNamed(folders: unknown, name: string): Folder | null {
	if (!Array.isArray(folders)) {
		return null;
	}
	const wanted = name.trim();
	return (folders as Folder[]).find((folder) => folder.name === wanted) ?? null;
}

/** The folders with this one first, and once. */
export function folderFirst<T extends Folder>(
	folder: T,
	folders: readonly T[] | null
): T[] {
	const others = (folders ?? []).filter(({ _id }) => _id !== folder._id);
	return [folder, ...others];
}

/** The ids with this one added, unless it is there. */
export function withFolderId(ids: readonly string[], id: string): string[] {
	return ids.includes(id) ? [...ids] : [...ids, id];
}
