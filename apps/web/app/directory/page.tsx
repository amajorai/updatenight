import { EmptyState } from "@updatenight/ui/components/empty";
import Link from "next/link";
import { cache } from "react";
import { directoryCard } from "@/src/components/agents/agent-list-card";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { ComponentListCard } from "@/src/components/directory/component-list-card";
import { ComponentsViewSwitch } from "@/src/components/directory/components-view-switch";
import { DirectoryFilters } from "@/src/components/directory/directory-filters";
import { LANDING_SUBTITLE } from "@/src/components/directory/directory-intro";
import { DirectorySortMenu } from "@/src/components/directory/directory-sort-menu";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import { InfiniteList } from "@/src/components/infinite-list";
import { JsonLd } from "@/src/components/json-ld";
import { ListingError } from "@/src/components/listing-error";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { PullToReload } from "@/src/components/pull-to-reload";
import { DirectoryListSample } from "@/src/components/route-loading";
import { ListShare } from "@/src/components/share/list-share";
import {
	type ComponentsView,
	countOfEverything,
	DIRECTORY_SORT_LABELS,
	DIRECTORY_TYPES,
	type DirectorySort,
	type DirectoryType,
	type DirectoryTypeId,
	directoryHref,
	directorySorts,
	emptyDirectoryTitle,
	parseComponentsView,
	parseDirectorySort,
	parseDirectoryType,
} from "@/src/lib/directory";
import {
	type ApiEntry,
	type ApiList,
	categorySponsorsOf,
	componentsQuery,
	DIRECTORY_PAGE_SIZE,
	directoryTypeQuery,
	entriesQuery,
	sortDirectoryPage,
	toEntry,
	toListedComponent,
} from "@/src/lib/directory-entries";
import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import type { SearchParams } from "@/src/lib/seo/metadata";
import { directoryListJsonLd } from "@/src/lib/seo/page-lists";
import { directoryPageMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";
import { loadDirectoryPage } from "./actions";

/** One read per visit: the head of a later page and its list share it. */
const fetchList = cache((path: string) => serverFetch<ApiList>(path));

export async function generateMetadata(props: {
	searchParams: Promise<SearchParams>;
}) {
	const type = parseDirectoryType(first((await props.searchParams).type));
	return directoryPageMetadata(props, async (page) => {
		const { items } = await fetchList(
			entriesQuery({
				...directoryTypeQuery(type.id),
				limit: DIRECTORY_PAGE_SIZE,
				page,
			})
		);
		return items.length;
	});
}

/** How many of the newest entries of a type name its category pills. */
const CATEGORY_SAMPLE = 200;
const MAX_CATEGORY_PILLS = 14;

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

/** "12 entries", and for a list of one "1 entry", "1 library", "1 tool". */
function countOf(total: number, noun: string): string {
	if (total !== 1) {
		return `${total.toLocaleString("en-US")} ${noun}`;
	}
	return noun.endsWith("ies")
		? `1 ${noun.slice(0, -3)}y`
		: `1 ${noun.slice(0, -1)}`;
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
		fetchList(
			everyComponent
				? componentsQuery({ page, q, sort })
				: entriesQuery({
						...directoryTypeQuery(type.id),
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
						...directoryTypeQuery(type.id),
						limit: CATEGORY_SAMPLE,
						withTotal: false,
					})
				).catch(() => NO_ITEMS),
		// The count on each type pill follows the search and the category.
		Promise.all(
			counted.map((option) =>
				serverFetch<ApiList>(
					entriesQuery({
						...directoryTypeQuery(option.id),
						category,
						q,
						limit: 1,
					})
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
	counts.all = countOfEverything(counts);

	return {
		// One of the two is filled: the cards of the type, or every component.
		items: everyComponent
			? []
			: sortDirectoryPage(type.id, list.items.map(toEntry), sort),
		components: everyComponent ? list.items.map(toListedComponent) : [],
		sponsors: everyComponent ? [] : categorySponsorsOf(list, { category, q }),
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

/** Structured data of the entries the plain list of a type shows. */
function ShownEntriesJsonLd({
	entries,
	type,
}: {
	entries: ReturnType<typeof toEntry>[];
	type: DirectoryTypeId;
}) {
	const data = directoryListJsonLd(type, entries);
	return data && <JsonLd data={data} />;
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
	const sorts = directorySorts(type.id, view, q);
	const sort = parseDirectorySort(type.id, view, first(params.sort), q);
	// The first page of a type, no filters, the usual order.
	const plain = !(category || q) && page === 1 && sort === sorts[0];
	// The landing view: the same of everything.
	const landing = type.id === "all" && plain;
	const title = type.id === "all" ? "Directory" : type.label;
	const everyComponent = view === "all";
	// The list of every component has no categories.
	const listCategory = everyComponent ? undefined : category;
	// In the order of the last change, each card says when that was.
	const showChanged = sort === "updated";

	const data = await fetchDirectory({
		category: listCategory,
		landing,
		page,
		q,
		sort,
		type,
		view,
	}).catch(() => null);
	if (!data) {
		return <ListingError title={title} />;
	}

	// An agent's card also has its install button.
	const EntryCard = directoryCard(type.id);
	const noun = listNoun(type, view);
	const shown = data.items.length + data.components.length;
	const countLine = countOf(data.total, noun);

	return (
		<div
			className={`relative ${PAGE_FRAME} ${PAGE_TOP} pb-20`}
			data-swipe-tabs=""
		>
			<PullToReload what="the directory" />
			{plain && <ShownEntriesJsonLd entries={data.items} type={type.id} />}
			{landing ? (
				<HomeSpotlight
					digest={isNewsletterPublic()}
					items={data.spotlight}
					subtitle={LANDING_SUBTITLE}
					total={data.counts.all}
				/>
			) : (
				<PageHeader className="mb-8" title={title} />
			)}

			<DirectoryFilters
				categories={data.categories}
				category={listCategory}
				counts={data.counts}
				q={q}
				sort={sort}
				type={type}
				view={view}
			/>

			<TabSlide name="directory" peek={<DirectoryListSample />} value={type.id}>
				{/* The count of the list, its order and, on Components, the switch
				    between its libraries and every component. The switch stays over
				    an empty list, so a search that finds no library can try the
				    components. On a phone the count and the order share the first
				    line and the switch takes the second. */}
				{(shown > 0 || type.id === "components") && (
					<div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-3">
						<h2 className="mr-auto text-[13.5px] text-foreground/60 tabular-nums">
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

				{data.sponsors.length > 0 && (
					<section
						aria-label="Sponsored"
						className="mb-9 grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
					>
						{data.sponsors.map((entry) => (
							<CatalogEntryCard
								entry={entry}
								feedback="directory"
								key={`sponsor-${entry._id}`}
							/>
						))}
					</section>
				)}

				{shown === 0 ? (
					<EmptyState
						action={
							page > 1 && (
								<Link
									className={pillClass(false)}
									href={directoryHref({
										type: type.id,
										view,
										category,
										q,
										sort,
									})}
								>
									Go to the first page
								</Link>
							)
						}
						title={emptyDirectoryTitle({
							category: listCategory,
							noun,
							page,
							q,
							total: data.total,
						})}
					/>
				) : (
					<InfiniteList
						className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
						// A new list for every filter: pages loaded for one never stay
						// under another.
						key={[type.id, view, category, q, sort].join("|")}
						loadPage={loadDirectoryPage.bind(null, BUILD_ID, {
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
							<EntryCard
								entry={entry}
								feedback="directory"
								key={entry._id}
								showChanged={showChanged}
							/>
						))}
						{data.components.map((component) => (
							<ComponentListCard
								feedback="directory"
								key={component.entry._id}
								showChanged={showChanged}
								{...component}
							/>
						))}
					</InfiniteList>
				)}

				<ListShare
					path={directoryHref({ type: type.id, view })}
					title={title}
				/>
			</TabSlide>
		</div>
	);
}
