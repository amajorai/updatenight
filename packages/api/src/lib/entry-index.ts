import { semanticSearchAvailable } from "./capabilities.ts";

/**
 * Keeps the index of the search by meaning in step with the directory. Both
 * do nothing while that search is not set up, and neither ever throws: a
 * failure is logged and the entry is still published or deleted.
 */

function logFailure(what: string, error: unknown): void {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`[search-index] ${what} failed: ${message}`);
}

/** Puts one published entry into the index as it is stored now. */
export async function indexPublishedEntry(entryId: string): Promise<void> {
	if (!semanticSearchAvailable()) {
		return;
	}
	try {
		const { Entry } = await import("@updatenight/db");
		const entry = await Entry.findOne({
			_id: entryId,
			status: "published",
		}).lean();
		if (!entry) {
			return;
		}
		const { embedEntry } = await import("@updatenight/ai");
		await embedEntry({
			...(entry as unknown as Parameters<typeof embedEntry>[0]),
			_id: entryId,
		});
	} catch (error) {
		logFailure(`indexing ${entryId}`, error);
	}
}

/** Takes deleted entries out of the index. */
export async function unindexEntries(ids: readonly unknown[]): Promise<void> {
	// Rows can be there although no provider key is set any more.
	if (!process.env.POSTGRES_URL?.trim() || ids.length === 0) {
		return;
	}
	try {
		const { deleteEntryChunks } = await import("@updatenight/db");
		await deleteEntryChunks(ids.map(String));
	} catch (error) {
		logFailure("removing deleted entries", error);
	}
}
