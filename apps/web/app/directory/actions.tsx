"use server";

import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { parseDirectoryType } from "@/src/lib/directory";
import { fetchDirectoryPage } from "@/src/lib/directory-entries";
import { listPage } from "@/src/lib/list-page";

/** A short filter value from a loader call, or undefined. */
function filterValue(value: unknown): string | undefined {
	if (typeof value !== "string") {
		return;
	}
	const trimmed = value.trim();
	return trimmed ? trimmed.slice(0, 200) : undefined;
}

/** The cards of one later page of the directory, for infinite scroll. */
export async function loadDirectoryPage(
	view: { category?: unknown; q?: unknown; type?: unknown },
	page: unknown
) {
	const type = parseDirectoryType(
		typeof view?.type === "string" ? view.type : undefined
	);
	const items = await fetchDirectoryPage({
		category: filterValue(view?.category),
		page: listPage(page),
		q: filterValue(view?.q),
		type: type.id,
	});
	return items.map((entry) => (
		<CatalogEntryCard entry={entry} key={entry._id} />
	));
}
