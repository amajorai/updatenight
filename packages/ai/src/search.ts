import { searchByVector } from "@updatenight/db";
import type { EntryKind } from "@updatenight/types";
import { embedWithCache } from "./embed.ts";

export interface SemanticSearchResult {
	entryId: string;
	kind: string;
	score: number;
}

export interface SemanticSearchOptions {
	kind?: EntryKind;
	limit?: number;
}

export async function semanticSearch(
	query: string,
	opts: SemanticSearchOptions = {}
): Promise<SemanticSearchResult[]> {
	const vec = await embedWithCache(query);
	return searchByVector({ vec, kind: opts.kind, limit: opts.limit ?? 24 });
}
