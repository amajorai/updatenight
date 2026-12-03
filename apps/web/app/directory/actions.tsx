"use server";

import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { ComponentListCard } from "@/src/components/directory/component-list-card";
import { parseComponentsView, parseDirectoryType } from "@/src/lib/directory";
import {
	fetchComponentsPage,
	fetchDirectoryPage,
} from "@/src/lib/directory-entries";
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
	view: { category?: unknown; q?: unknown; type?: unknown; view?: unknown },
	page: unknown
) {
	const type = parseDirectoryType(
		typeof view?.type === "string" ? view.type : undefined
	);
	const q = filterValue(view?.q);
	if (parseComponentsView(type.id, filterValue(view?.view)) === "all") {
		const components = await fetchComponentsPage({ page: listPage(page), q });
		return components.map((component) => (
			<ComponentListCard key={component.entry._id} {...component} />
		));
	}
	const items = await fetchDirectoryPage({
		category: filterValue(view?.category),
		page: listPage(page),
		q,
		type: type.id,
	});
	return items.map((entry) => (
		<CatalogEntryCard entry={entry} key={entry._id} />
	));
}
