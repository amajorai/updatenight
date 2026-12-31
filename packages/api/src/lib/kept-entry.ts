import { ENTRY_DETAIL_EXCLUDED_FIELDS } from "./entry-list-query.ts";

/** The most merges one old address is followed through; also ends a circle. */
const MAX_MERGES = 5;

/**
 * The published entry that a merged duplicate lives on in, or null. The entry
 * it was merged into can be merged into another one later, so the way goes on
 * until a published entry.
 */
export async function keptEntryOf(
	kind: string,
	slug: string
): Promise<Record<string, unknown> | null> {
	const { Entry } = await import("@updatenight/db");
	let where: Record<string, unknown> = { slug };
	for (let merges = 0; merges < MAX_MERGES; merges++) {
		const merged = (await Entry.findOne({ ...where, kind, status: "archived" })
			.select("duplicateOf")
			.lean()) as { duplicateOf?: unknown } | null;
		if (!merged?.duplicateOf) {
			return null;
		}
		where = { _id: merged.duplicateOf };
		const kept = (await Entry.findOne({ ...where, kind, status: "published" })
			.select(ENTRY_DETAIL_EXCLUDED_FIELDS)
			.lean()) as Record<string, unknown> | null;
		if (kept) {
			return kept;
		}
	}
	return null;
}
