"use server";

import { directoryCard } from "@/src/components/agents/agent-list-card";
import { ComponentListCard } from "@/src/components/directory/component-list-card";
import {
	parseComponentsView,
	parseDirectorySort,
	parseDirectoryType,
} from "@/src/lib/directory";
import {
	fetchComponentsPage,
	fetchDirectoryPage,
} from "@/src/lib/directory-entries";
import { isThisBuild } from "@/src/lib/fresh/build-id";
import { listPage } from "@/src/lib/list-page";

/** A short filter value from a loader call, or undefined. */
function filterValue(value: unknown): string | undefined {
	if (typeof value !== "string") {
		return;
	}
	const trimmed = value.trim();
	return trimmed ? trimmed.slice(0, 200) : undefined;
}

/**
 * The cards of one later page of the directory, for infinite scroll. Null for
 * a page of another build, which cannot show the cards of this one.
 */
export async function loadDirectoryPage(
	build: unknown,
	view: {
		category?: unknown;
		q?: unknown;
		sort?: unknown;
		type?: unknown;
		view?: unknown;
	},
	page: unknown
) {
	if (!isThisBuild(build)) {
		return null;
	}
	const type = parseDirectoryType(
		typeof view?.type === "string" ? view.type : undefined
	);
	const q = filterValue(view?.q);
	const componentsView = parseComponentsView(type.id, filterValue(view?.view));
	const sort = parseDirectorySort(
		type.id,
		componentsView,
		filterValue(view?.sort),
		q
	);
	const showChanged = sort === "updated";
	if (componentsView === "all") {
		const components = await fetchComponentsPage({
			page: listPage(page),
			q,
			sort,
		});
		return components.map((component) => (
			<ComponentListCard
				feedback="directory"
				key={component.entry._id}
				showChanged={showChanged}
				{...component}
			/>
		));
	}
	const items = await fetchDirectoryPage({
		category: filterValue(view?.category),
		page: listPage(page),
		q,
		sort,
		type: type.id,
	});
	const EntryCard = directoryCard(type.id);
	return items.map((entry) => (
		<EntryCard
			entry={entry}
			feedback="directory"
			key={entry._id}
			showChanged={showChanged}
		/>
	));
}
