import { directoryHref, directoryTypeOfKind } from "./directory";

/** The most results the search page asks for; the search API allows 50. */
export const SEARCH_LIMIT = 48;

/**
 * "12 results". A full list was cut at the limit and the search API does not
 * say how many more there are, so it is never called all of the results.
 */
export function searchCount(shown: number): string {
	if (shown >= SEARCH_LIMIT) {
		return `The ${shown} best matches`;
	}
	return `${shown} ${shown === 1 ? "result" : "results"}`;
}

/** Where a search that was cut goes on: the same words in the directory. */
export function moreResultsHref(
	shown: number,
	query: string,
	kind?: string
): string | null {
	if (shown < SEARCH_LIMIT) {
		return null;
	}
	return directoryHref({
		q: query,
		type: kind ? directoryTypeOfKind(kind) : "all",
		view: kind === "component" ? "all" : "libraries",
	});
}
