import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";
import { cutText } from "@/src/lib/cut-text";

/** The longest text the search API takes. */
const MAX_QUERY = 500;

/** What Next.js gives for an address: a name that comes twice is a list. */
export interface SearchParams {
	kind?: string | string[];
	q?: string | string[];
}

function first(value: string | string[] | undefined): string | undefined {
	return Array.isArray(value) ? value[0] : value;
}

/**
 * The search an address asks for: the first text, no longer than the API
 * takes, and only a kind that exists.
 */
export function searchFromAddress(params: SearchParams): {
	kind?: CatalogEntryKind;
	q: string;
} {
	const kind = first(params.kind);
	return {
		kind: CATALOG_ENTRY_KINDS.find((known) => known === kind),
		q: cutText((first(params.q) ?? "").trim(), MAX_QUERY).trim(),
	};
}
