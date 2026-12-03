import { connectedDb } from "./connected-db.ts";
import { PUBLISHED_NEWS } from "./news-list.ts";

type Row = Record<string, unknown> & { _id: unknown };

/** How many published stories name this publisher as their outlet. */
export async function publishedStoryCount(brandId: unknown): Promise<number> {
	const { News } = await connectedDb();
	return News.countDocuments({ ...PUBLISHED_NEWS, brandId });
}

/**
 * The publishers that are news outlets, with the given fields and
 * `newsCount`, their published stories. Most stories first; outlets with
 * as many stories stay in name order.
 */
export async function listNewsOutlets(
	fields: string
): Promise<(Row & { newsCount: number })[]> {
	const { Brand, News } = await connectedDb();
	// The same test as the partial index on outletKey, so the index answers.
	const outlets = (await Brand.find({ outletKey: { $type: "string" } })
		.select(fields)
		.sort({ name: 1 })
		.lean()) as Row[];
	if (outlets.length === 0) {
		return [];
	}
	const counts = (await News.aggregate([
		{
			$match: {
				...PUBLISHED_NEWS,
				brandId: { $in: outlets.map((outlet) => outlet._id) },
			},
		},
		{ $group: { _id: "$brandId", count: { $sum: 1 } } },
	])) as { _id: unknown; count: number }[];
	const countOf = new Map(counts.map((row) => [String(row._id), row.count]));
	return (
		outlets
			.map((outlet) => ({
				...outlet,
				newsCount: countOf.get(String(outlet._id)) ?? 0,
			}))
			// Array sort is stable, so the name order of the query breaks ties.
			.sort((a, b) => b.newsCount - a.newsCount)
	);
}

/**
 * Takes the outlet off every story of the given publishers, before they are
 * deleted. A story without an outlet is linked again by the next outlet
 * sweep; one left pointing at a deleted publisher never would be.
 */
export async function unlinkStoriesOf(
	brandIds: readonly unknown[]
): Promise<void> {
	// Only real ids reach the filter: it must never widen to other stories.
	const ids = brandIds.filter((id) => id !== undefined && id !== null);
	if (ids.length === 0) {
		return;
	}
	const { News } = await connectedDb();
	await News.updateMany({ brandId: { $in: ids } }, { $unset: { brandId: 1 } });
}
