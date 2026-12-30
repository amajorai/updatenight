import { UNSORTED } from "./folder-address";
import type { LibraryPage, PageCounts } from "./types";

export const NO_PAGE_COUNTS: PageCounts = { byFolder: {}, unfiled: 0 };

/** The counts in the answer of GET /api/me/folders. */
export function toPageCounts(answer: unknown): PageCounts {
	const { folders, unfiledCount } = (answer ?? {}) as {
		folders?: { _id: string; itemCount?: number }[];
		unfiledCount?: number;
	};
	return {
		byFolder: Object.fromEntries(
			(folders ?? []).map(({ _id, itemCount }) => [_id, itemCount ?? 0])
		),
		unfiled: unfiledCount ?? 0,
	};
}

/** How many saved pages a folder holds, UNSORTED those in none, null all. */
export function pagesIn(
	{ byFolder, unfiled }: PageCounts,
	folder: string | null
): number {
	if (folder === UNSORTED) {
		return unfiled;
	}
	if (folder !== null) {
		return byFolder[folder] ?? 0;
	}
	return Object.values(byFolder).reduce((sum, count) => sum + count, unfiled);
}

/** The counts after a page of this folder, or of none, was deleted. */
export function withoutPage(
	counts: PageCounts,
	folderId: string | null
): PageCounts {
	const { byFolder, unfiled } = counts;
	if (folderId === null || byFolder[folderId] === undefined) {
		return { byFolder, unfiled: Math.max(0, unfiled - 1) };
	}
	return {
		byFolder: { ...byFolder, [folderId]: Math.max(0, byFolder[folderId] - 1) },
		unfiled,
	};
}

/** The counts after a folder was deleted: its pages are in none now. */
export function withoutFolder(
	{ byFolder, unfiled }: PageCounts,
	id: string
): PageCounts {
	return {
		byFolder: Object.fromEntries(
			Object.entries(byFolder).filter(([folder]) => folder !== id)
		),
		unfiled: unfiled + (byFolder[id] ?? 0),
	};
}

/** Whether a page belongs in the list of this folder; null lists them all. */
export function inFolder(
	page: Pick<LibraryPage, "folder">,
	folder: string | null
): boolean {
	if (folder === null) {
		return true;
	}
	return folder === UNSORTED
		? page.folder === null
		: page.folder?._id === folder;
}
