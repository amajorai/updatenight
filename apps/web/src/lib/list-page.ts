/** The highest page an infinite list asks for; guards the public loaders. */
export const MAX_LIST_PAGE = 10_000;

/** A page number from a query or a loader call, or 1 when it is not one. */
export function listPage(value: unknown): number {
	const page = typeof value === "string" ? Number(value) : value;
	return typeof page === "number" &&
		Number.isSafeInteger(page) &&
		page >= 1 &&
		page <= MAX_LIST_PAGE
		? page
		: 1;
}
