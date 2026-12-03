import { EmptyState } from "@updatenight/ui/components/empty";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { DirectoryFilters } from "@/src/components/directory/directory-filters";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import { InfiniteList } from "@/src/components/infinite-list";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { CatalogListJsonLd } from "@/src/components/seo/list-json-ld";
import { ListShare } from "@/src/components/share/list-share";
import {
	DIRECTORY_TYPES,
	type DirectoryType,
	type DirectoryTypeId,
	directoryHref,
	parseDirectoryType,
} from "@/src/lib/directory";
import {
	type ApiEntry,
	type ApiList,
	DIRECTORY_PAGE_SIZE,
	entriesQuery,
	sortDirectoryPage,
	toEntry,
} from "@/src/lib/directory-entries";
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

async function fetchDirectory(input: {
	category?: string;
	landing: boolean;
	page: number;
	q?: string;
	type: DirectoryType;
}) {
	const { category, landing, page, q, type } = input;
	const counted = DIRECTORY_TYPES.filter((option) => option.kind);
	const [list, sample, typeTotals, showcase, libraries] = await Promise.all([
		serverFetch<ApiList>(
			entriesQuery({
				kind: type.kind,
				category,
				q,
				limit: DIRECTORY_PAGE_SIZE,
				page,
			})
		),
		serverFetch<ApiList>(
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

	const items = sortDirectoryPage(type.id, list.items.map(toEntry));

	return {
		items,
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
	// The landing view: everything, first page, no filters.
	const landing = type.id === "all" && !category && !q && page === 1;
	const title = type.id === "all" ? "Directory" : type.label;

	const data = await fetchDirectory({ category, landing, page, q, type }).catch(
		() => null
	);
	if (!data) {
		return <ListingError subtitle={SUBTITLES[type.id]} title={title} />;
	}

	const noun = type.id === "all" ? "entries" : type.label.toLowerCase();
	const listJsonLd = LIST_JSON_LD[type.id];

	return (
		<div className="mx-auto w-full max-w-[1440px] px-4 pb-20 sm:px-8">
			{listJsonLd && <CatalogListJsonLd kind={listJsonLd} />}
			{landing ? (
				<HomeSpotlight
					items={data.spotlight}
					subtitle={SUBTITLES.all}
					total={data.counts.all}
				/>
			) : (
				<PageHeader
					className="mb-8 pt-8 sm:pt-10"
					subtitle={SUBTITLES[type.id]}
					title={title}
				/>
			)}

			<DirectoryFilters
				categories={data.categories}
				category={category}
				counts={data.counts}
				q={q}
				type={type}
			/>

			{data.items.length === 0 ? (
				<EmptyState
					title={
						q
							? `Nothing matches "${q}" here yet.`
							: `No ${noun} in this category yet.`
					}
				/>
			) : (
				<>
					<h2 className="mb-5 text-[13.5px] text-foreground/50 tabular-nums">
						{landing
							? "Newest first"
							: `${data.total.toLocaleString("en-US")} ${noun}`}
					</h2>
					<InfiniteList
						className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
						loadPage={loadDirectoryPage.bind(null, {
							category,
							q,
							type: type.id,
						})}
						nextHref={directoryHref({
							type: type.id,
							category,
							q,
							page: page + 1,
						})}
						noun={noun}
						page={page}
						pages={data.pages}
					>
						{data.items.map((entry) => (
							<CatalogEntryCard entry={entry} key={entry._id} />
						))}
					</InfiniteList>
				</>
			)}

			<ListShare path={directoryHref({ type: type.id })} title={title} />
		</div>
	);
}
