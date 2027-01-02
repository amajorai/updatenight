const EMPTY = [null, ""];

/**
 * The part of a search filter that leaves out a component without a library
 * or without a name there: it has no page, so a match would lead nowhere.
 * Every other kind stays.
 */
export const ENTRIES_WITH_PAGE = {
	$nor: [
		{ componentLibrarySlug: { $in: EMPTY }, kind: "component" },
		{ componentSlug: { $in: EMPTY }, kind: "component" },
	],
};

/**
 * The part of a list filter that keeps single components with a page of
 * their own. That page is under the component's library (see entryPagePath),
 * so a component without a library, or with one that is not published, has
 * nothing to open. Libraries that are not published are few, so their slugs
 * are named in the filter.
 */
export async function openComponentsFilter(): Promise<Record<string, unknown>> {
	const { Entry } = await import("@updatenight/db");
	const closed: unknown[] = await Entry.distinct("slug", {
		kind: "component-library",
		status: { $ne: "published" },
	});
	return {
		componentLibrarySlug: { $nin: [...EMPTY, ...closed] },
		componentSlug: { $nin: EMPTY },
	};
}
