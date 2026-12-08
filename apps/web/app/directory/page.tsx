import { EmptyState } from "@updatenight/ui/components/empty";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { ComponentListCard } from "@/src/components/directory/component-list-card";
import { ComponentsViewSwitch } from "@/src/components/directory/components-view-switch";
import { DirectoryFilters } from "@/src/components/directory/directory-filters";
import { DirectorySortMenu } from "@/src/components/directory/directory-sort-menu";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import { InfiniteList } from "@/src/components/infinite-list";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { CatalogListJsonLd } from "@/src/components/seo/list-json-ld";
import { ListShare } from "@/src/components/share/list-share";
import {
	type ComponentsView,
	DIRECTORY_SORT_LABELS,
	DIRECTORY_TYPES,
	type DirectorySort,
	type DirectoryType,
	type DirectoryTypeId,
	directoryHref,
	directorySorts,
	parseComponentsView,
	parseDirectorySort,
	parseDirectoryType,
} from "@/src/lib/directory";
import {
	type ApiEntry,
	type ApiList,
	componentsQuery,
	DIRECTORY_PAGE_SIZE,
	entriesQuery,
	sortDirectoryPage,
	toEntry,
	toListedComponent,
} from "@/src/lib/directory-entries";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { directoryPageMetadata } from "@/src/lib/seo/pages";
import type { ListJsonLdKind } from "@/src/lib/seo/structured-data";
import { serverFetch } from "@/src/lib/server-api";
import { loadDirectoryPage } from "./actions";

export const generateMetadata = directoryPageMetadata;

/** How many of the newest entries of a type name its category pills. */
const CATEGORY_SAMPLE = 200;
const MAX_CATEGORY_PILLS = 14;

/** The ItemList structured data each type view carries. */
const LIST_JSON_LD: Partial<Record<DirectoryTypeId, ListJsonLdKind>> = {
	tools: "tool",
	skills: "skill",
	mcp: "mcp",
	components: "library",
};

const SUBTITLES: Record<DirectoryTypeId, string> = {
	all: "Tools, agent skills, MCP servers and component libraries shared by the Update Night community.",
	tools: "Apps, frameworks, SDKs and APIs for developers.",
	skills: "Agent skills and reusable prompt packages for coding agents.",
	mcp: "MCP servers and Model Context Protocol integrations for AI agents.",
	components: "UI kits and component libraries, each with a live gallery.",
};

/** The Components type as one list of every component of every library. */
const EVERY_COMPONENT_SUBTITLE =
	"Every component of every library in one list, each with its live picture.";

function first(value: string | string[] | undefined): string | undefined {
	const raw = Array.isArray(value) ? value[0] : value;
	const trimmed = raw?.trim();
	return trimmed ? trimmed.slice(0, 200) : undefined;
}

/** The most common categories of a sample, with the chosen one always kept. */
function topCategories(sample: ApiEntry[], chosen?: string): string[] {
	const counts = new Map<string, number>();
	for (const entry of sample) {
		for (const name of entry.categories ?? []) {
			counts.set(name, (counts.get(name) ?? 0) + 1);
		}
	}
	const names = [...counts.entries()]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, MAX_CATEGORY_PILLS)
		.map(([name]) => name);
	if (chosen && !names.includes(chosen)) {
		names.unshift(chosen);
	}
	return names;
}

/** a0, b0, a1, b1, ... for as long as either list lasts. */
function interleave<T>(a: T[], b: T[]): T[] {
	const out: T[] = [];
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		if (a[i]) {
			out.push(a[i]);
		}
		if (b[i]) {
			out.push(b[i]);
		}
	}
	return out;
}

const NO_ITEMS: ApiList = { items: [] };

/** What the count line and the loader call the cards of a view. */
function listNoun(type: DirectoryType, view: ComponentsView): string {
	if (type.id === "all") {
		return "entries";
	}
	if (type.id === "components") {
		return view === "all" ? "components" : "libraries";
	}
	return type.label.toLowerCase();
}

async function fetchDirectory(input: {
	category?: string;
	landing: boolean;
	page: number;
	q?: string;
	sort: DirectorySort;
	type: DirectoryType;
	view: ComponentsView;
}) {
	const { category, landing, page, q, sort, type, view } = input;
	// Every component in one list: single components, libraries mixed. They
	// have no categories of their own, so that view has no category pills.
	const everyComponent = view === "all";
	const counted = DIRECTORY_TYPES.filter((option) => option.kind);
	const [list, sample, typeTotals, showcase, libraries] = await Promise.all([
		serverFetch<ApiList>(
			everyComponent
				? componentsQuery({ page, q, sort })
				: entriesQuery({
						kind: type.kind,
						category,
						q,
						sort,
						limit: DIRECTORY_PAGE_SIZE,
						page,
					})
		),
		everyComponent
			? NO_ITEMS
			: serverFetch<ApiList>(
					entriesQuery({
						kind: type.kind,
						limit: CATEGORY_SAMPLE,
						withTotal: false,
					})
				).catch(() => NO_ITEMS),
		// The count on each type pill follows the search and the category.
		Promise.all(
			counted.map((option) =>
				serverFetch<ApiList>(
					entriesQuery({ kind: option.kind, category, q, limit: 1 })
				)
					.then((res) => [option.id, res.total] as const)
					.catch(() => [option.id, undefined] as const)
			)
		),
		landing
			? serverFetch<ApiList>(
					entriesQuery({
						kind: "tool",
						picture: "real",
						limit: 3,
						withTotal: false,
					})
				).catch(() => NO_ITEMS)
			: NO_ITEMS,
		landing
			? serverFetch<ApiList>(
					entriesQuery({
						kind: "component-library",
						picture: "real",
						limit: 2,
						withTotal: false,
					})
				).catch(() => NO_ITEMS)
			: NO_ITEMS,
	]);

	const counts: Partial<Record<DirectoryTypeId, number>> = {};
	for (const [id, total] of typeTotals) {
		if (total !== undefined) {
			counts[id] = total;
		}
	}
	const typed = Object.values(counts);
	if (typed.length === counted.length) {
		counts.all = typed.reduce((sum, n) => sum + n, 0);
	}

	return {
		// One of the two is filled: the cards of the type, or every component.
		items: everyComponent
			? []
			: sortDirectoryPage(type.id, list.items.map(toEntry), sort),
		components: everyComponent ? list.items.map(toListedComponent) : [],
		total: list.total ?? list.items.length,
		pages: list.pages ?? 1,
		counts,
		categories: topCategories(sample.items, category),
		spotlight: interleave(
			showcase.items.map(toEntry),
			libraries.items.map(toEntry)
		),
	};
}

export default async function DirectoryPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const params = await searchParams;
	const type = parseDirectoryType(first(params.type));
	const category = first(params.category);
	const q = first(params.q);
	const page = Math.min(
		Math.max(Number.parseInt(first(params.page) ?? "1", 10) || 1, 1),
		10_000
	);
	const view = parseComponentsView(type.id, first(params.view));
	const sorts = directorySorts(type.id, view);
	const sort = parseDirectorySort(type.id, view, first(params.sort));
	// The landing view: everything, first page, no filters, the usual order.
	const landing =
		type.id === "all" && !category && !q && page === 1 && sort === sorts[0];
	const title = type.id === "all" ? "Directory" : type.label;
	const everyComponent = view === "all";
	// In the order of the last change, each card says when that was.
	const showChanged = sort === "updated";
	const subtitle = everyComponent
		? EVERY_COMPONENT_SUBTITLE
		: SUBTITLES[type.id];

	const data = await fetchDirectory({
		category: everyComponent ? undefined : category,
		landing,
		page,
		q,
		sort,
		type,
		view,
	}).catch(() => null);
	if (!data) {
		return <ListingError subtitle={subtitle} title={title} />;
	}

	const noun = listNoun(type, view);
	const listJsonLd = LIST_JSON_LD[type.id];
	const shown = data.items.length + data.components.length;
	const countLine = `${data.total.toLocaleString("en-US")} ${noun}`;

	return (
		<div className="mx-auto w-full max-w-[1440px] px-4 pb-20 sm:px-8">
			{listJsonLd && <CatalogListJsonLd kind={listJsonLd} />}
			{landing ? (
				<HomeSpotlight
					digest={isNewsletterPublic()}
					items={data.spotlight}
					subtitle={SUBTITLES.all}
					total={data.counts.all}
				/>
			) : (
				<PageHeader
					className="mb-8 pt-8 sm:pt-10"
					subtitle={subtitle}
					title={title}
				/>
			)}

			<DirectoryFilters
				categories={data.categories}
				category={everyComponent ? undefined : category}
				counts={data.counts}
				q={q}
				sort={sort}
				type={type}
				view={view}
			/>

			{/* The count of the list, its order and, on Components, the switch
			    between its libraries and every component. The switch stays over
			    an empty list, so a search that finds no library can try the
			    components. On a phone the count and the order share the first
			    line and the switch takes the second. */}
			{(shown > 0 || type.id === "components") && (
				<div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-3">
					<h2 className="mr-auto text-[13.5px] text-foreground/50 tabular-nums">
						{shown > 0 && countLine}
					</h2>
					{type.id === "components" && (
						<div className="order-last w-full sm:order-none sm:w-auto">
							<ComponentsViewSwitch
								category={category}
								q={q}
								sort={sort}
								view={view}
							/>
						</div>
					)}
					{shown > 0 && (
						<DirectorySortMenu
							options={sorts.map((value) => ({
								value,
								label: DIRECTORY_SORT_LABELS[value],
								href: directoryHref({
									type: type.id,
									view,
									category,
									q,
									sort: value,
								}),
							}))}
							sort={sort}
						/>
					)}
				</div>
			)}

			{shown === 0 ? (
				<EmptyState
					title={
						q
							? `Nothing matches "${q}" here yet.`
							: `No ${noun} in this category yet.`
					}
				/>
			) : (
				<InfiniteList
					className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
					// A new list for every filter: pages loaded for one never stay
					// under another.
					key={[type.id, view, category, q, sort].join("|")}
					loadPage={loadDirectoryPage.bind(null, {
						category,
						q,
						sort,
						type: type.id,
						view,
					})}
					nextHref={directoryHref({
						type: type.id,
						view,
						category,
						q,
						sort,
						page: page + 1,
					})}
					noun={noun}
					page={page}
					pages={data.pages}
				>
					{data.items.map((entry) => (
						<CatalogEntryCard
							entry={entry}
							key={entry._id}
							showChanged={showChanged}
						/>
					))}
					{data.components.map((component) => (
						<ComponentListCard
							key={component.entry._id}
							showChanged={showChanged}
							{...component}
						/>
					))}
				</InfiniteList>
			)}

			<ListShare path={directoryHref({ type: type.id, view })} title={title} />
		</div>
	);
}
