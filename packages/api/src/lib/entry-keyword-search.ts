import {
	type KeywordPlan,
	planKeywordSearch,
	runKeywordSearch,
	sameText,
	TEXT_SCORE,
} from "./keyword-search.ts";

type EntryModel = typeof import("@updatenight/db").Entry;
type Fields = Record<string, 1>;

interface EntryLookup {
	/** The `_id` is always read. */
	fields: Fields;
	/** What every entry has to be, such as published. */
	filter: Record<string, unknown>;
	limit: number;
}

/**
 * The entries whose name is the query, in any case, best text match first.
 * The text index finds the candidates, so no other entry is opened.
 */
export async function entriesNamed<T>(
	Entry: EntryModel,
	plan: KeywordPlan,
	{ fields, filter, limit }: EntryLookup
): Promise<T[]> {
	return (await Entry.find(
		{
			...filter,
			$text: { $search: plan.textSearch },
			name: sameText(plan.query),
		},
		{ ...fields, score: TEXT_SCORE }
	)
		.sort({ score: TEXT_SCORE, _id: 1 })
		.limit(limit)
		.lean()) as unknown as T[];
}

/**
 * Entries found by keywords: those with the searched name first, because the
 * text score alone puts an entry that repeats the words before them, then the
 * others by score. Names that start with the query answer when the text index
 * finds nothing or fails.
 */
export async function searchEntriesByKeyword<T extends { _id?: unknown }>(
	Entry: EntryModel,
	q: string,
	lookup: EntryLookup,
	onTextFailure?: (error: unknown) => void
): Promise<T[]> {
	const { fields, filter, limit } = lookup;
	const plan = planKeywordSearch(q);
	const { items } = await runKeywordSearch<T>(
		q,
		{
			byText: async (textSearch) => {
				const [found, named] = await Promise.all([
					Entry.find(
						{ ...filter, $text: { $search: textSearch } },
						{ ...fields, score: TEXT_SCORE }
					)
						.sort({ score: TEXT_SCORE, _id: 1 })
						.limit(limit)
						.lean() as unknown as Promise<T[]>,
					plan ? entriesNamed<T>(Entry, plan, lookup) : [],
				]);
				const rows = new Map<string, T>();
				for (const row of [...named, ...found]) {
					const id = String(row._id);
					if (!rows.has(id)) {
						rows.set(id, row);
					}
				}
				return [...rows.values()].slice(0, limit);
			},
			byPrefix: async (prefixPattern) =>
				(await Entry.find(
					{ ...filter, name: { $regex: prefixPattern, $options: "i" } },
					fields
				)
					.sort({ name: 1, _id: 1 })
					.limit(limit)
					.lean()) as unknown as T[],
		},
		onTextFailure
	);
	return items;
}
