import { EmptyState } from "@updatenight/ui/components/empty";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import {
	DirectoryFilters,
	DirectoryPager,
} from "@/src/components/directory/directory-filters";
import { SubscribeField } from "@/src/components/home/home-hero";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import { usableLibraryShots } from "@/src/components/library-shots";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { CatalogListJsonLd } from "@/src/components/seo/list-json-ld";
import { ListShare } from "@/src/components/share/list-share";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import {
	DIRECTORY_TYPES,
	type DirectoryType,
	type DirectoryTypeId,
	directoryHref,
	parseDirectoryType,
} from "@/src/lib/directory";
import { directoryPageMetadata } from "@/src/lib/seo/pages";
import type { ListJsonLdKind } from "@/src/lib/seo/structured-data";
import { serverFetch } from "@/src/lib/server-api";

export const generateMetadata = directoryPageMetadata;

/** Cards per page: divides into rows of 2, 3 and 4. */
const PAGE_SIZE = 48;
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

interface ApiEntry {
	_id: string;
	brandId?: string;
	categories?: string[];
	featured?: boolean;
	kind: DiscoveryEntry["kind"];
	name: string;
	ogImage?: string;
	/** Component libraries: photos of their components' live demos. */
	previewShots?: DiscoveryEntry["libraryShots"];
	pricing: DiscoveryEntry["pricing"];
	sharedAt?: string;
	slug: string;
	sponsored?: boolean;
	tagline: string;
}

interface ApiList {
	items: ApiEntry[];
	pages?: number;
	total?: number;
}

interface ApiBrand {
	_id: string;
	logo?: string;
	name: string;
	slug: string;
	verified?: boolean;
}

type Brands = Map<string, NonNullable<DiscoveryEntry["brand"]>>;

function first(value: string | string[] | undefined): string | undefined {
	const raw = Array.isArray(value) ? value[0] : value;
	const trimmed = raw?.trim();
	return trimmed ? trimmed.slice(0, 200) : undefined;
}

function entriesQuery(input: {
	category?: string;
	kind?: string;
	limit: number;
	page?: number;
	picture?: "real";
	q?: string;
	withTotal?: boolean;
}): string {
	const params = new URLSearchParams();
	if (input.kind) {
		params.set("kind", input.kind);
	}
	if (input.category) {
		params.set("category", input.category);
	}
	if (input.q) {
		params.set("q", input.q);
	}
	if (input.picture) {
		params.set("picture", input.picture);
	}
	params.set("limit", String(input.limit));
	if (input.page && input.page > 1) {
		params.set("page", String(input.page));
	}
	if (input.withTotal === false) {
		params.set("withTotal", "false");
	}
	return `/api/entries?${params.toString()}`;
}

function toEntry(e: ApiEntry, brands: Brands): DiscoveryEntry {
	return {
		_id: String(e._id),
		kind: e.kind,
		slug: e.slug,
		name: e.name,
		tagline: e.tagline,
		pricing: e.pricing,
		categories: e.categories ?? [],
		ogImage: e.ogImage,
		libraryShots: e.previewShots,
		sharedAt: e.sharedAt,
		sponsored: e.sponsored ?? false,
		featured: e.featured ?? false,
		brand: e.brandId ? (brands.get(e.brandId) ?? null) : null,
	};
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
	const [list, sample, brandList, typeTotals, showcase, libraries] =
		await Promise.all([
			serverFetch<ApiList>(
				entriesQuery({ kind: type.kind, category, q, limit: PAGE_SIZE, page })
			),
			serverFetch<ApiList>(
				entriesQuery({
					kind: type.kind,
					limit: CATEGORY_SAMPLE,
					withTotal: false,
				})
			).catch(() => NO_ITEMS),
			serverFetch<ApiBrand[]>("/api/brands").catch(() => []),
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

	const brands: Brands = new Map(
		(Array.isArray(brandList) ? brandList : []).map((b) => [
			b._id,
			{ name: b.name, slug: b.slug, logo: b.logo, verified: b.verified },
		])
	);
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

	const items = list.items.map((e) => toEntry(e, brands));
	if (type.id === "components") {
		// Libraries with photos of their own components lead the page; the rest
		// keep their order, so share images don't stand in for components.
		items.sort(
			(a, b) =>
				Number(usableLibraryShots(b.libraryShots).length > 0) -
				Number(usableLibraryShots(a.libraryShots).length > 0)
		);
	}

	return {
		items,
		total: list.total ?? list.items.length,
		pages: list.pages ?? 1,
		counts,
		categories: topCategories(sample.items, category),
		spotlight: interleave(
			showcase.items.map((e) => toEntry(e, brands)),
			libraries.items.map((e) => toEntry(e, brands))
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

	const from = (page - 1) * PAGE_SIZE + 1;
	const to = from + data.items.length - 1;
	const noun = type.id === "all" ? "entries" : type.label.toLowerCase();
	const listJsonLd = LIST_JSON_LD[type.id];

	return (
		<div className="mx-auto w-full max-w-[1440px] px-4 pb-20 sm:px-8">
			{listJsonLd && <CatalogListJsonLd kind={listJsonLd} />}
			{landing ? (
				<section className="px-2 pt-10 pb-10 text-center sm:pt-14 sm:pb-12">
					<p className="inline-flex h-8 items-center gap-2 rounded-full bg-frame px-3.5 text-[13px] text-foreground/65">
						<span
							aria-hidden="true"
							className="size-2 rounded-full accent-drift"
						/>
						Directory
						{data.counts.all ? (
							<>
								<span aria-hidden="true" className="text-foreground/25">
									/
								</span>
								{data.counts.all.toLocaleString("en-US")} picks
							</>
						) : null}
					</p>
					<h1 className="mx-auto mt-6 max-w-4xl font-display font-normal text-[44px] text-foreground leading-[0.98] tracking-[-0.02em] sm:text-[76px]">
						The best AI tools, <br className="hidden sm:block" />
						<em className="text-foreground/55 italic">sorted every night.</em>
					</h1>
					<p className="mx-auto mt-5 max-w-lg text-[15px] text-foreground/60 leading-relaxed sm:text-base">
						{SUBTITLES.all} One short email a week with the best of them.
					</p>
					<SubscribeField />
				</section>
			) : (
				<PageHeader
					className="mb-8 pt-8 sm:pt-10"
					subtitle={SUBTITLES[type.id]}
					title={title}
				/>
			)}

			{landing && <HomeSpotlight items={data.spotlight} />}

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
							: `${from.toLocaleString("en-US")} to ${to.toLocaleString("en-US")} of ${data.total.toLocaleString("en-US")} ${noun}`}
					</h2>
					<div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
						{data.items.map((entry) => (
							<CatalogEntryCard entry={entry} key={entry._id} />
						))}
					</div>
				</>
			)}

			<DirectoryPager
				category={category}
				page={page}
				pages={data.pages}
				q={q}
				type={type.id}
			/>
			<ListShare path={directoryHref({ type: type.id })} title={title} />
		</div>
	);
}
