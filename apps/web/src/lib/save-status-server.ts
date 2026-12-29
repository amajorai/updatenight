import { serverFetch } from "./server-api";

export interface SaveStatus {
	collectionIds: string[];
	saved: boolean;
	saveId: string | null;
}

/**
 * Whether the visitor saved an entry, read while the page renders on the
 * server, with the visitor's cookies. Undefined when it can not be read (a
 * visitor who is signed out, or the API is down): the button then asks from
 * the browser when it is tapped.
 */
export async function serverSaveStatus(
	entryId: string
): Promise<SaveStatus | undefined> {
	try {
		const status = await serverFetch<Partial<SaveStatus>>(
			`/api/library/saves/check?entryId=${encodeURIComponent(entryId)}`
		);
		return {
			collectionIds: status.collectionIds ?? [],
			saved: status.saved === true,
			saveId: status.saveId ?? null,
		};
	} catch {
		return;
	}
}
