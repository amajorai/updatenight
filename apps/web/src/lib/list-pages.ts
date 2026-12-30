/** The last page the API reads of a list. */
const MAX_PAGE = 500;

/** The `page` of an address, 1 when it is missing or not a page. */
export function pageOf(value: string | string[] | undefined): number {
	const page = Number(Array.isArray(value) ? value[0] : value);
	return Number.isInteger(page) && page > 1 ? Math.min(page, MAX_PAGE) : 1;
}

/** How many pages a list of `total` fills, at least one. */
export function pagesOf(total: number, limit: number): number {
	return Math.min(MAX_PAGE, Math.max(1, Math.ceil(total / Math.max(1, limit))));
}

/**
 * The address of a list with its filters, for a link that can be shared.
 * Empty filters and the first page are left out.
 */
export function listHref(
	path: string,
	filters: Record<string, string | undefined>,
	page = 1
): string {
	const query = new URLSearchParams();
	for (const [name, value] of Object.entries(filters)) {
		if (value) {
			query.set(name, value);
		}
	}
	if (page > 1) {
		query.set("page", String(page));
	}
	return query.size > 0 ? `${path}?${query}` : path;
}
