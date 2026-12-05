import { getComponentLibraryHref } from "@updatenight/types/component-library";

/**
 * The orders of the components on a library's own page, each with the name
 * its menu shows. The page opens with the pictured components first.
 */
export const LIBRARY_SORT_LABELS = {
	pictures: "Pictures first",
	updated: "Recently updated",
	newest: "Newest",
	name: "A to Z",
} as const;

export type LibrarySort = keyof typeof LIBRARY_SORT_LABELS;

export const LIBRARY_SORTS = Object.keys(LIBRARY_SORT_LABELS) as LibrarySort[];

/** The order a ?sort= value names, or the one the page opens in. */
export function parseLibrarySort(value: string | undefined): LibrarySort {
	return LIBRARY_SORTS.find((sort) => sort === value) ?? "pictures";
}

/** A library's page in an order; the one it opens in has the plain address. */
export function librarySortHref(slug: string, sort: LibrarySort): string {
	const href = getComponentLibraryHref(slug);
	return sort === "pictures" ? href : `${href}?sort=${sort}`;
}
