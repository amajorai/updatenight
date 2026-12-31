import { unindexEntries } from "./entry-index.ts";

/** Shown when an entry can not be deleted because a sponsor still pays. */
const SPONSORED =
	"A sponsorship of this entry is still running. Cancel it under Sponsorships first.";

/**
 * Deletes entries for good, with the components of a deleted library, their
 * saves, their ended sponsorships, their links in news stories and their
 * place in the search index. Returns why not when a sponsorship of one of them is still running: its row is the
 * only way to end the subscription behind it.
 */
export async function hardDeleteEntries(
	ids: readonly string[]
): Promise<string | null> {
	const { Entry, News, Save, Sponsorship } = await import("@updatenight/db");
	const childIds = await Entry.find({
		kind: "component",
		parentLibraryId: { $in: ids },
	}).distinct("_id");
	const deletedIds = [...ids, ...childIds];
	const running = await Sponsorship.find({
		entryId: { $in: deletedIds },
		status: "active",
	})
		.select("_id")
		.limit(1)
		.lean();
	if (running.length > 0) {
		return SPONSORED;
	}
	await Promise.all([
		Entry.deleteMany({ _id: { $in: deletedIds } }),
		Save.deleteMany({ entryId: { $in: deletedIds } }),
		Sponsorship.deleteMany({ entryId: { $in: deletedIds } }),
		News.updateMany(
			{ entries: { $in: deletedIds } },
			{ $pull: { entries: { $in: deletedIds } } }
		),
	]);
	await unindexEntries(deletedIds);
	return null;
}
