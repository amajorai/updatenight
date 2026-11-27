import { searchByVector } from "@updatenight/db";
import type { CatalogEntryKind } from "@updatenight/types";
import { embedWithCache } from "./embed.ts";

export interface SemanticSearchResult {
	entryId: string;
	kind: string;
	score: number;
}

export interface SemanticSearchOptions {
	/**
	 * Runs before the query is sent to the embedding provider, and not at all
	 * when the query's embedding is in the cache. Throwing stops the search
	 * before any provider call.
	 */
	beforeUncachedEmbedding?: () => Promise<void> | void;
	kind?: CatalogEntryKind;
	limit?: number;
}

export async function semanticSearch(
	query: string,
	opts: SemanticSearchOptions = {}
): Promise<SemanticSearchResult[]> {
	const { embedding } = await embedWithCache(query, {
		beforeProviderCall: opts.beforeUncachedEmbedding,
	});
	return searchByVector({
		vec: embedding,
		kind: opts.kind,
		limit: opts.limit ?? 24,
	});
}
