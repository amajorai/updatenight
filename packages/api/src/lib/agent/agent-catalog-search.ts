import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";
import { connectedDb } from "../connected-db.ts";
import { searchEntriesByKeyword } from "../entry-keyword-search.ts";
import { ENTRIES_WITH_PAGE } from "../open-components.ts";
import { logSearchFailure, semanticSearchReady } from "../search-mode.ts";
import {
	asksForComponents,
	joinRanked,
	matchNames,
	type NamedEntry,
	nameKey,
	type RankedList,
	tellingWords,
} from "./agent-catalog-rank.ts";

/**
 * The search behind the agent's directory lookups. It asks three ways at
 * once: names that look like the question (also with a typo or other
 * spacing), words in the text index, and meaning. A way that is down or slow
 * is left out, and the others answer.
 */

const MINUTE = 60_000;
const NAMES_TTL = 10 * MINUTE;
const MEANING_TIMEOUT_MS = 6000;
/** How many entries each way gives before they are joined. */
const LIST_LENGTH = 12;

const NEAR_WEIGHT = 3;
const MEANING_WEIGHT = 1.2;
const PART_WEIGHT = 1;
const WORDS_WEIGHT = 1;
// There are four times as many components as everything else together, so
// they weigh less unless the question is about them.
const COMPONENT_SHARE = 0.4;

const WHOLE_KINDS = CATALOG_ENTRY_KINDS.filter((kind) => kind !== "component");

export interface SearchedEntry {
	_id?: unknown;
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind?: string;
	name?: string;
	slug?: string;
	tagline?: string;
}

const ENTRY_FIELDS = {
	_id: 1,
	componentLibrarySlug: 1,
	componentSlug: 1,
	kind: 1,
	name: 1,
	slug: 1,
	tagline: 1,
} as const;

export interface CatalogSearch {
	/** Other words for the same thing, searched along with the question. */
	alternatives?: string[];
	kind?: CatalogEntryKind;
	limit: number;
	query: string;
}

export interface CatalogFound {
	entries: SearchedEntry[];
	/** Whether an entry has the name that was asked for, or nearly. */
	named: boolean;
}

type KindedName = NamedEntry & { kind: string };

let names: { list: Promise<KindedName[]>; until: number } | null = null;

async function readNames(): Promise<KindedName[]> {
	const { Entry } = await connectedDb();
	const rows = (await Entry.find(
		{ status: "published", kind: { $ne: "component" } },
		{ _id: 1, kind: 1, name: 1, slug: 1 }
	).lean()) as unknown as SearchedEntry[];
	return rows.map((row) => ({
		id: String(row._id),
		kind: row.kind ?? "",
		name: row.name ?? "",
		slug: row.slug ?? "",
	}));
}

/**
 * The names of everything but components, kept for ten minutes. An entry that
 * is newer than that is still found by its words.
 */
async function publishedNames(): Promise<KindedName[]> {
	if (!names || Date.now() >= names.until) {
		names = { list: readNames(), until: Date.now() + NAMES_TTL };
	}
	try {
		return await names.list;
	} catch (error) {
		names = null;
		logSearchFailure("names could not be read, left out", error);
		return [];
	}
}

/** Forgets the names. For tests. */
export function resetPublishedNames(): void {
	names = null;
}

async function byWords(
	query: string,
	kind: CatalogEntryKind | { $ne: "component" },
	seen: Map<string, SearchedEntry>
): Promise<string[]> {
	const { Entry } = await connectedDb();
	try {
		const rows = await searchEntriesByKeyword<SearchedEntry>(
			Entry,
			tellingWords(query).join(" "),
			{
				fields: ENTRY_FIELDS,
				filter: { status: "published", kind, ...ENTRIES_WITH_PAGE },
				limit: LIST_LENGTH,
			}
		);
		return rows.map((row) => {
			const id = String(row._id);
			seen.set(id, row);
			return id;
		});
	} catch (error) {
		logSearchFailure("word search failed, left out", error, query);
		return [];
	}
}

/**
 * The nearest entries by meaning, one list per group of kinds. Each kind is
 * asked on its own, so a large one does not crowd out the rest.
 */
async function nearestIn(
	query: string,
	groups: readonly (readonly CatalogEntryKind[])[]
): Promise<string[][]> {
	const { semanticSearch } = await import("@updatenight/ai");
	const ask = (kind: CatalogEntryKind) =>
		semanticSearch(query, { kind, limit: LIST_LENGTH });
	const [first, ...rest] = groups.flat();
	if (!first) {
		return groups.map(() => []);
	}
	// The first search keeps the meaning of the words, so the others reuse it
	// rather than ask the provider again.
	const found = await ask(first);
	found.push(...(await Promise.all(rest.map(ask))).flat());
	found.sort((a, b) => b.score - a.score);
	return groups.map((group) =>
		found
			.filter(({ kind }) => group.some((wanted) => wanted === kind))
			.slice(0, LIST_LENGTH)
			.map(({ entryId }) => entryId)
	);
}

async function byMeaning(
	query: string,
	groups: readonly (readonly CatalogEntryKind[])[]
): Promise<string[][]> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		if (!(await semanticSearchReady())) {
			return [];
		}
		return await Promise.race([
			nearestIn(query, groups),
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() => reject(new Error("search by meaning timed out")),
					MEANING_TIMEOUT_MS
				);
			}),
		]);
	} catch (error) {
		logSearchFailure("search by meaning failed, left out", error, query);
		return [];
	} finally {
		clearTimeout(timer);
	}
}

/** Every list one wording gives. Without a kind, components have their own. */
async function listsFor(
	query: string,
	kind: CatalogEntryKind | undefined,
	seen: Map<string, SearchedEntry>
): Promise<RankedList[]> {
	if (kind) {
		const [words, meaning] = await Promise.all([
			byWords(query, kind, seen),
			byMeaning(query, [[kind]]),
		]);
		return [
			{ ids: words, weight: WORDS_WEIGHT },
			{ ids: meaning[0] ?? [], weight: MEANING_WEIGHT },
		];
	}
	const share = asksForComponents(query) ? 1 : COMPONENT_SHARE;
	const [words, componentWords, [meaning = [], componentMeaning = []]] =
		await Promise.all([
			byWords(query, { $ne: "component" }, seen),
			byWords(query, "component", seen),
			byMeaning(query, [WHOLE_KINDS, ["component"]]),
		]);
	return [
		{ ids: words, weight: WORDS_WEIGHT },
		{ ids: meaning, weight: MEANING_WEIGHT },
		{ ids: componentWords, weight: WORDS_WEIGHT * share },
		{ ids: componentMeaning, weight: MEANING_WEIGHT * share },
	];
}

/** Reads the entries no search has read yet; only published ones count. */
async function readMissing(
	ids: string[],
	seen: Map<string, SearchedEntry>
): Promise<void> {
	const missing = ids.filter((id) => !seen.has(id));
	if (missing.length === 0) {
		return;
	}
	const { Entry } = await connectedDb();
	const rows = (await Entry.find(
		{ _id: { $in: missing }, status: "published", ...ENTRIES_WITH_PAGE },
		ENTRY_FIELDS
	).lean()) as unknown as SearchedEntry[];
	for (const row of rows) {
		seen.set(String(row._id), row);
	}
}

/** The published entries that fit a question best, best first. */
export async function findInCatalog({
	alternatives = [],
	kind,
	limit,
	query,
}: CatalogSearch): Promise<CatalogFound> {
	const wordings = [
		...new Map(
			[query, ...alternatives]
				.filter((wording) => nameKey(wording))
				.map((wording) => [nameKey(wording), wording] as const)
		).values(),
	];
	if (wordings.length === 0) {
		return { entries: [], named: false };
	}
	const seen = new Map<string, SearchedEntry>();
	const [known, ...lists] = await Promise.all([
		publishedNames(),
		...wordings.map((wording) => listsFor(wording, kind, seen)),
	]);
	const ofKind = kind ? known.filter((entry) => entry.kind === kind) : known;
	const matches = wordings.map((wording) => matchNames(wording, ofKind));
	const joined = joinRanked([
		...lists.flat(),
		...matches.flatMap(({ near, part }) => [
			{ ids: near.slice(0, LIST_LENGTH), weight: NEAR_WEIGHT },
			{ ids: part.slice(0, LIST_LENGTH), weight: PART_WEIGHT },
		]),
	]);
	const wanted = new Set(wordings.map(nameKey));
	const sameName = joined.filter((id) =>
		wanted.has(nameKey(seen.get(id)?.name ?? ""))
	);
	const order = [
		...new Set([
			...matches.flatMap(({ exact }) => exact),
			...sameName,
			...joined,
		]),
	];
	// Some of them may be off the site by now, so a few more are read.
	await readMissing(order.slice(0, limit * 3), seen);
	return {
		entries: order.flatMap((id) => seen.get(id) ?? []).slice(0, limit),
		named:
			sameName.length > 0 ||
			matches.some(({ exact, near }) => exact.length + near.length > 0),
	};
}
