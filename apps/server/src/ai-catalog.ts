/**
 * The published catalog entries that match the member's latest question,
 * found by semantic search before the model answers. Only published entries
 * reach the prompt.
 */

import type { semanticSearch as SemanticSearch } from "@updatenight/ai";
import { entryPagePath } from "@updatenight/types/entry-path";

export const MAX_CATALOG_ENTRIES = 10;

export interface CatalogContextEntry {
	kind: string;
	name: string;
	/** The entry's page on the web app, null when it has none. */
	path: string | null;
	slug: string;
	tagline: string;
}

/**
 * The search is a help, not the answer: without it the model still has its
 * tools, so a search that is down must not stop the chat.
 */
async function matchesOf(search: typeof SemanticSearch, query: string) {
	try {
		return await search(query, { limit: MAX_CATALOG_ENTRIES });
	} catch (error) {
		console.error("[/ai] could not search the catalog:", error);
		return [];
	}
}

export async function findCatalogContext(
	query: string
): Promise<CatalogContextEntry[]> {
	if (!query) {
		return [];
	}
	const [{ semanticSearch }, { connectMongo, Entry }] = await Promise.all([
		import("@updatenight/ai"),
		import("@updatenight/db"),
	]);
	await connectMongo();

	const matches = await matchesOf(semanticSearch, query);
	if (matches.length === 0) {
		return [];
	}

	const entries = await Entry.find(
		{
			_id: { $in: matches.map((match) => match.entryId) },
			status: "published",
		},
		{
			_id: 1,
			componentLibrarySlug: 1,
			componentSlug: 1,
			kind: 1,
			name: 1,
			slug: 1,
			tagline: 1,
		}
	).lean();
	const entriesById = new Map(
		entries.map((entry) => [String(entry._id), entry])
	);

	return matches.flatMap((match) => {
		const entry = entriesById.get(match.entryId);
		return entry
			? [
					{
						kind: entry.kind,
						name: entry.name,
						path: entryPagePath({
							componentLibrarySlug: entry.componentLibrarySlug,
							componentSlug: entry.componentSlug,
							kind: entry.kind,
							slug: entry.slug,
						}),
						slug: entry.slug,
						tagline: entry.tagline,
					},
				]
			: [];
	});
}
