import { connectedDb } from "./connected-db.ts";

/**
 * Takes the maker off every entry of the given publishers, before they are
 * deleted. An entry without a maker is linked again by the next maker run;
 * one left pointing at a deleted publisher never would be.
 */
export async function unlinkEntriesOf(
	brandIds: readonly unknown[]
): Promise<void> {
	// Only real ids reach the filter: it must never widen to other entries.
	const ids = brandIds.filter((id) => id !== undefined && id !== null);
	if (ids.length === 0) {
		return;
	}
	const { Entry } = await connectedDb();
	await Entry.updateMany({ brandId: { $in: ids } }, { $unset: { brandId: 1 } });
}
