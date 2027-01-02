import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";
import { entryPagePath } from "@updatenight/types/entry-path";
import { z } from "zod";
import { connectedDb } from "../connected-db.ts";
import { findInCatalog, type SearchedEntry } from "./agent-catalog-search.ts";

/**
 * The read tools of the agent. They run without asking: one searches the
 * published catalog, the other lists the signed-in member's own personal
 * saves that are still published. Neither writes, and the saves query carries
 * the member's id.
 */

export const CATALOG_RESULTS = 8;
export const SAVED_RESULTS = 20;
const MAX_ALTERNATIVES = 2;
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
		.describe(
			"Only entries of this kind. Leave out unless the member asked for one kind."
		),
	alternatives: z
		.array(z.string().min(1).max(200))
		.max(MAX_ALTERNATIVES)
		.optional()
		.describe(
			"Up to two other wordings of the same need, in English: a synonym, the category, or what the thing does."
		),
});

export const findSavedToolsInput = z.strictObject({
	query: z
		.string()
		.max(200)
		.optional()
		.describe("Words in the name or tagline. Leave out to list the newest."),
});

function catalogItem(entry: SearchedEntry): CatalogItem {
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

export interface CatalogLookup {
	alternatives?: string[];
	kind?: CatalogEntryKind;
	query: string;
}

/** Published catalog entries for a question, the best first. */
export async function searchCatalog(
	input: CatalogLookup
): Promise<CatalogItem[]> {
	return (await lookUpCatalog(input)).results;
}

export const NO_SUCH_NAME =
	"No entry has this name; these are the closest by words and meaning. If the member asked for something by name, or none of these fits, search again with other words, then use searchWeb. Do not offer one of these as the thing they named.";

/** The same search, with a note for the model when no entry has the name. */
export async function lookUpCatalog(
	input: CatalogLookup
): Promise<{ note?: string; results: CatalogItem[] }> {
	const { entries, named } = await findInCatalog({
		...input,
		limit: CATALOG_RESULTS,
	});
	const results = entries.map(catalogItem);
	return named ? { results } : { note: NO_SUCH_NAME, results };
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
		.lean()) as { entryId?: SearchedEntry | null }[];
	const words = (input.query ?? "")
		.toLowerCase()
		.split(WHITESPACE)
		.filter(Boolean);
	return saves
		.map((save) => save.entryId)
		.filter((entry): entry is SearchedEntry => Boolean(entry?.slug))
		.filter((entry) => {
			const text = `${entry.name ?? ""} ${entry.tagline ?? ""}`.toLowerCase();
			return words.every((word) => text.includes(word));
		})
		.slice(0, SAVED_RESULTS)
		.map(catalogItem);
}
