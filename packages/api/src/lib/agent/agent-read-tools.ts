import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";
import { entryPagePath } from "@updatenight/types/entry-path";
import { z } from "zod";
import { connectedDb } from "../connected-db.ts";
import { runKeywordSearch, TEXT_SCORE } from "../keyword-search.ts";

/**
 * The read tools of the agent. They run without asking: one searches the
 * published catalog, the other lists the signed-in member's own personal
 * saves that are still published. Neither writes, and the saves query carries
 * the member's id.
 */

export const CATALOG_RESULTS = 8;
export const SAVED_RESULTS = 20;
// How many of the newest saves a filtered listing looks through.
const SAVED_WINDOW = 200;
const WHITESPACE = /\s+/;

export interface CatalogItem {
	kind: string;
	name: string;
	/** The entry's page on the web app, null when it has none. */
	path: string | null;
	slug: string;
	tagline: string;
}

export const searchCatalogInput = z.strictObject({
	query: z.string().min(1).max(200).describe("What to look for."),
	kind: z
		.enum(CATALOG_ENTRY_KINDS)
		.optional()
		.describe("Only entries of this kind."),
});

export const findSavedToolsInput = z.strictObject({
	query: z
		.string()
		.max(200)
		.optional()
		.describe("Words in the name or tagline. Leave out to list the newest."),
});

interface EntryRow {
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind?: string;
	name?: string;
	slug?: string;
	tagline?: string;
}

function catalogItem(entry: EntryRow): CatalogItem {
	const kind = entry.kind ?? "";
	const slug = entry.slug ?? "";
	return {
		kind,
		name: entry.name ?? "",
		path: entryPagePath({
			componentLibrarySlug: entry.componentLibrarySlug,
			componentSlug: entry.componentSlug,
			kind,
			slug,
		}),
		slug,
		tagline: entry.tagline ?? "",
	};
}

const ENTRY_FIELDS = {
	_id: 0,
	componentLibrarySlug: 1,
	componentSlug: 1,
	kind: 1,
	name: 1,
	slug: 1,
	tagline: 1,
} as const;

/** Published catalog entries that match the words of `query`. */
export async function searchCatalog(input: {
	kind?: CatalogEntryKind;
	query: string;
}): Promise<CatalogItem[]> {
	const { Entry } = await connectedDb();
	const base: Record<string, unknown> = { status: "published" };
	if (input.kind) {
		base.kind = input.kind;
	}
	const { items } = await runKeywordSearch<EntryRow>(input.query, {
		byText: async (textSearch) =>
			(await Entry.find(
				{ ...base, $text: { $search: textSearch } },
				{ ...ENTRY_FIELDS, score: TEXT_SCORE }
			)
				.sort({ score: TEXT_SCORE, _id: 1 })
				.limit(CATALOG_RESULTS)
				.lean()) as EntryRow[],
		byPrefix: async (prefixPattern) =>
			(await Entry.find(
				{ ...base, name: { $regex: prefixPattern, $options: "i" } },
				ENTRY_FIELDS
			)
				.sort({ name: 1, _id: 1 })
				.limit(CATALOG_RESULTS)
				.lean()) as EntryRow[],
	});
	return items.map(catalogItem);
}

/** The member's own personal saves, newest first, matching `query`. */
export async function findSavedTools(
	userId: string,
	input: { query?: string }
): Promise<CatalogItem[]> {
	const { Save } = await connectedDb();
	const saves = (await Save.find(
		{ userId, organizationId: null },
		{ entryId: 1 }
	)
		.sort({ createdAt: -1, _id: -1 })
		.limit(SAVED_WINDOW)
		.populate({
			path: "entryId",
			match: { status: "published" },
			select: "componentLibrarySlug componentSlug kind name slug tagline",
		})
		.lean()) as { entryId?: EntryRow | null }[];
	const words = (input.query ?? "")
		.toLowerCase()
		.split(WHITESPACE)
		.filter(Boolean);
	return saves
		.map((save) => save.entryId)
		.filter((entry): entry is EntryRow => Boolean(entry?.slug))
		.filter((entry) => {
			const text = `${entry.name ?? ""} ${entry.tagline ?? ""}`.toLowerCase();
			return words.every((word) => text.includes(word));
		})
		.slice(0, SAVED_RESULTS)
		.map(catalogItem);
}
