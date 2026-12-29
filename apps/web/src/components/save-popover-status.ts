"use client";

import { entrySaves, useLiveState } from "@/src/lib/live-state";

type SaveStatus = NonNullable<ReturnType<typeof entrySaves.get>>;

const EMPTY_IDS: string[] = [];

interface InitialSaveStatus {
	initialCollectionIds?: string[];
	initialSaved?: boolean;
	initialSaveId?: string | null;
}

/**
 * The save state of one entry. A save made in this tab, on this button or
 * another copy of the entry, wins over the page's own value, which Back may
 * replay from before it.
 */
export function useEntrySaveStatus(
	entryId: string,
	{ initialCollectionIds, initialSaved, initialSaveId }: InitialSaveStatus
) {
	const live = useLiveState(entrySaves, entryId);
	const saved = live?.saved ?? initialSaved ?? false;
	const saveId = live ? live.saveId : (initialSaveId ?? null);
	const collectionIds = live
		? live.collectionIds
		: (initialCollectionIds ?? EMPTY_IDS);
	const setStatus = (next: Partial<SaveStatus>) => {
		const now = entrySaves.get(entryId) ?? {
			collectionIds: initialCollectionIds ?? [],
			saved: initialSaved ?? false,
			saveId: initialSaveId ?? null,
		};
		entrySaves.set(entryId, { ...now, ...next });
	};
	return {
		collectionIds,
		saved,
		saveId,
		setCollectionIds: (value: string[]) => setStatus({ collectionIds: value }),
		setSaved: (value: boolean) => setStatus({ saved: value }),
		setSaveId: (value: string | null) => setStatus({ saveId: value }),
	};
}

/** Whether the save state of an entry is known well enough to file it. */
export function knownSaveStatus(
	entryId: string,
	initialSaved: boolean | undefined
): boolean {
	const known = entrySaves.get(entryId);
	if (known) {
		// A save still waiting for the server has no id to file it with.
		return !known.saved || known.saveId !== null;
	}
	return initialSaved !== undefined;
}

/** Shows a save or unsave that waits in the outbox on every copy of the entry. */
export function showPendingSave(entryId: string, waiting: "save" | "unsave") {
	const now = entrySaves.get(entryId);
	entrySaves.set(
		entryId,
		waiting === "unsave"
			? { collectionIds: [], saved: false, saveId: null }
			: {
					collectionIds: now?.collectionIds ?? [],
					saved: true,
					saveId: now?.saveId ?? null,
				}
	);
}

/** Shows what the server holds for the entry on every copy of it. */
export function showServerSave(
	entryId: string,
	status: { collectionIds?: string[]; saved: boolean; saveId?: string | null }
) {
	entrySaves.set(entryId, {
		collectionIds: status.collectionIds ?? [],
		saved: status.saved,
		saveId: status.saveId ?? null,
	});
}
