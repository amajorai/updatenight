import type { CatalogEntryKind } from "@updatenight/types/entry";
import type { PipelineStage } from "mongoose";
import { componentMixPipeline } from "./component-mix.ts";
import { type EntryListSort, entryListSort } from "./entry-list-query.ts";
import {
	escapeRegex,
	normalizeKeywordQuery,
	TEXT_SCORE,
} from "./keyword-search.ts";

type EntryModel = typeof import("@updatenight/db").Entry;

interface PageBounds {
	limit: number;
	skip: number;
}

/** What may follow the searched words in a name that starts with them. */
const WORD_END = "(?:[^\\p{L}\\p{M}\\p{N}]|$)";

/**
 * The ids of one page of a search, best match first.
 *
 * The score of the text index adds up every place a word is found in, so an
 * entry that repeats the words in its tags and texts comes before the one that
 * is simply called that. Here an entry with the searched name comes first,
 * then the names that start with the searched words, then all others. The
 * score orders each of the three, and the id settles ties, so pages never
 * overlap.
 */
export function bestMatchPipeline(
	filter: Record<string, unknown>,
	q: string,
	page: PageBounds
): PipelineStage[] {
	const words = escapeRegex(normalizeKeywordQuery(q));
	const nameMatches = (regex: string) => ({
		$regexMatch: { input: { $ifNull: ["$name", ""] }, options: "i", regex },
	});
	return [
		{ $match: filter },
		{
			$project: {
				nameRank: {
					$cond: [
						nameMatches(`^\\s*${words}\\s*$`),
						0,
						{ $cond: [nameMatches(`^\\s*${words}${WORD_END}`), 1, 2] },
					],
				},
				score: TEXT_SCORE,
			},
		},
		{ $sort: { nameRank: 1, score: -1, _id: 1 } },
		{ $skip: page.skip },
		{ $limit: page.limit },
		{ $project: { _id: 1 } },
	];
}

// The order comes from an aggregation over ids, the rows from one find.
async function rowsInOrder<T extends { _id: unknown }>(
	Entry: EntryModel,
	pipeline: PipelineStage[],
	fields: string | Record<string, 0 | 1>
): Promise<T[]> {
	const order = (await Entry.aggregate(pipeline)) as { _id: unknown }[];
	if (order.length === 0) {
		return [];
	}
	const rows = (await Entry.find({ _id: { $in: order.map((row) => row._id) } })
		.select(fields)
		.lean()) as unknown as T[];
	const byId = new Map(rows.map((row) => [String(row._id), row]));
	return order.flatMap((row) => byId.get(String(row._id)) ?? []);
}

export interface EntryListRead {
	componentLibrarySlug?: string;
	fields: string | Record<string, 0 | 1>;
	/** From `buildEntryListFilter`, with the same `q`. */
	filter: Record<string, unknown>;
	kind?: CatalogEntryKind;
	page: PageBounds;
	q?: string;
	/** "mix" is for single components only; any other list is newest first. */
	sort: EntryListSort | "mix";
}

/** One page of the catalog list, in the order that was asked for. */
export async function readEntryList<T extends { _id: unknown }>(
	Entry: EntryModel,
	{ componentLibrarySlug, fields, filter, kind, page, q, sort }: EntryListRead
): Promise<T[]> {
	if (sort === "mix" && kind === "component") {
		return await rowsInOrder(Entry, componentMixPipeline(filter, page), fields);
	}
	if (sort === "best" && q?.trim()) {
		return await rowsInOrder(Entry, bestMatchPipeline(filter, q, page), fields);
	}
	const order = entryListSort(sort === "mix" ? "newest" : sort, kind, {
		componentLibrarySlug,
		q,
	});
	return (await Entry.find(filter)
		.sort(order)
		.skip(page.skip)
		.limit(page.limit)
		.select(fields)
		.lean()) as unknown as T[];
}
