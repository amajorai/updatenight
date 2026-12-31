import type { NewsMedia } from "@updatenight/types/news";
import type { ItemOrigin } from "@updatenight/types/origin";
import { usableLibraryShots } from "@/src/components/library-shots";
import { AGENT_SLUGS, agentPath, isAgentSlug } from "@/src/lib/agents/registry";
import {
	type DiscoveryEntry,
	type EntryMaker,
	entryGithub,
	entryMaker,
	entryOwnLogo,
} from "@/src/lib/catalog-entry";
import {
	DIRECTORY_TYPES,
	type DirectorySort,
	type DirectoryTypeId,
} from "@/src/lib/directory";
import { serverFetch } from "@/src/lib/server-api";

/** Cards per page: divides into rows of 2, 3 and 4. */
export const DIRECTORY_PAGE_SIZE = 48;

/** The library a single component comes from, as the list API names it. */
export interface ComponentLibraryRef {
	/** The logo of the library's maker, when it has one. */
	logo?: string;
	name: string;
	slug: string;
}

/** A single component of the list of every component, with its library. */
export interface ListedComponent {
	entry: DiscoveryEntry;
	library: ComponentLibraryRef | null;
}

export interface ApiEntry {
	_id: string;
	/** The maker, embedded by the list API on items that have one. */
	brand?: EntryMaker | null;
	categories?: string[];
	/** Single components: when the sync last saw it appear or change. */
	componentChangedAt?: string;
	/** Single components: the library, its slug there and its live picture. */
	componentLibrarySlug?: string;
	componentPreview?: DiscoveryEntry["componentPreview"];
	componentSlug?: string;
	featured?: boolean;
	/** Its GitHub repository: the last push and the stars, when read. */
	github?: { pushedAt?: string; stars?: number } | null;
	kind: DiscoveryEntry["kind"];
	/** Single components in a list across libraries: where each comes from. */
	library?: Partial<ComponentLibraryRef> | null;
	/** Its pictures and videos; sent where `screenshots` is. */
	media?: NewsMedia[];
	name: string;
	ogImage?: string;
	/** "curated" when a person picked it, "auto" when the automation found it. */
	origin?: ItemOrigin;
	/** Component libraries: photos of their components' live demos. */
	previewShots?: DiscoveryEntry["libraryShots"];
	pricing: DiscoveryEntry["pricing"];
	/** The stored gallery; only the For you feed and `fields=full` send it. */
	screenshots?: string[];
	sharedAt?: string;
	slug: string;
	sponsored?: boolean;
	tagline: string;
}

export interface ApiList {
	items: ApiEntry[];
	pages?: number;
	/** The category sponsors of the kind, on its first page only. */
	sponsored?: ApiEntry[];
	total?: number;
}

/**
 * The paid category sponsors to show above the list: those the list API sent
 * for the first page of one kind, while the reader neither searches nor
 * filters by category. They are a block of their own, so the ordinary list
 * and its order stay as the API answered them.
 */
export function categorySponsorsOf(
	list: ApiList,
	view: { category?: string; q?: string }
): DiscoveryEntry[] {
	if (view.q || view.category) {
		return [];
	}
	return (list.sponsored ?? []).map((entry) =>
		toEntry({ ...entry, sponsored: true })
	);
}

/**
 * What the list API is asked for a type: its kind, and for the agents, which
 * are tools, the slugs of the ones we know how to install.
 */
export function directoryTypeQuery(type: DirectoryTypeId): {
	kind?: string;
	slugs?: readonly string[];
} {
	const kind = DIRECTORY_TYPES.find((option) => option.id === type)?.kind;
	return type === "agents" ? { kind, slugs: AGENT_SLUGS } : { kind };
}

export function entriesQuery(input: {
	category?: string;
	kind?: string;
	limit: number;
	page?: number;
	picture?: "real";
	q?: string;
	/** Only the entries with these slugs. */
	slugs?: readonly string[];
	/** "mix": single components take turns between their libraries. */
	sort?: DirectorySort;
	withTotal?: boolean;
}): string {
	const params = new URLSearchParams();
	if (input.kind) {
		params.set("kind", input.kind);
	}
	if (input.slugs) {
		params.set("slugs", input.slugs.join(","));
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
	// The order of the list API when none is named: the best match of a
	// search, else newest first. "best" itself is never sent.
	const unnamed = input.q ? "best" : "newest";
	if (input.sort && input.sort !== "best" && input.sort !== unnamed) {
		params.set("sort", input.sort);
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

/** When an API item last changed, or undefined without a real date. */
function changedAtOf(e: ApiEntry): string | undefined {
	const value =
		e.kind === "component" ? e.componentChangedAt : e.github?.pushedAt;
	return typeof value === "string" && !Number.isNaN(Date.parse(value))
		? value
		: undefined;
}

export function toEntry(e: ApiEntry): DiscoveryEntry {
	return {
		_id: String(e._id),
		kind: e.kind,
		slug: e.slug,
		name: e.name,
		tagline: e.tagline,
		pricing: e.pricing,
		categories: e.categories ?? [],
		ogImage: e.ogImage,
		logo: entryOwnLogo(e),
		github: entryGithub(e),
		libraryShots: e.previewShots,
		sharedAt: e.sharedAt,
		changedAt: changedAtOf(e),
		sponsored: e.sponsored ?? false,
		featured: e.featured ?? false,
		brand: entryMaker(e),
		origin: e.origin,
	};
}

/**
 * A single component as the list of every component shows it: its card and
 * the library under it. The library line stands where a maker would, so the
 * card itself carries none.
 */
export function toListedComponent(e: ApiEntry): ListedComponent {
	const library = e.library;
	return {
		entry: {
			...toEntry(e),
			brand: null,
			componentLibrarySlug: e.componentLibrarySlug,
			componentPreview: e.componentPreview,
			componentSlug: e.componentSlug,
		},
		library:
			library?.name && library.slug
				? {
						name: library.name,
						slug: library.slug,
						...(library.logo ? { logo: library.logo } : {}),
					}
				: null,
	};
}

/**
 * The list API address of one page of every component: libraries mixed,
 * unless another order is asked for.
 */
export function componentsQuery(input: {
	page: number;
	q?: string;
	sort?: DirectorySort;
	withTotal?: boolean;
}): string {
	return entriesQuery({
		kind: "component",
		q: input.q,
		sort: input.sort ?? "mix",
		limit: DIRECTORY_PAGE_SIZE,
		page: input.page,
		withTotal: input.withTotal,
	});
}

/** One page of the list of every component, for a search. */
export async function fetchComponentsPage(input: {
	page: number;
	q?: string;
	sort?: DirectorySort;
}): Promise<ListedComponent[]> {
	const list = await serverFetch<ApiList>(
		componentsQuery({ ...input, withTotal: false })
	);
	return list.items.map(toListedComponent);
}

/**
 * Component libraries with photos of their own components lead a page; the
 * rest keep their order, so share images don't stand in for components.
 * Only the order the list opens in: an order the reader chose is kept as
 * the list API answers it. An agent opens its own page, with its install.
 */
export function sortDirectoryPage(
	type: DirectoryTypeId,
	items: DiscoveryEntry[],
	sort: DirectorySort = "newest"
): DiscoveryEntry[] {
	if (type === "agents") {
		return items
			.filter((entry) => isAgentSlug(entry.slug))
			.map((entry) => ({ ...entry, href: agentPath(entry.slug) }));
	}
	if (type !== "components" || sort !== "newest") {
		return items;
	}
	return [...items].sort(
		(a, b) =>
			Number(usableLibraryShots(b.libraryShots).length > 0) -
			Number(usableLibraryShots(a.libraryShots).length > 0)
	);
}

/** One page of directory cards for a type, category and search. */
export async function fetchDirectoryPage(input: {
	category?: string;
	page: number;
	q?: string;
	sort?: DirectorySort;
	type: DirectoryTypeId;
}): Promise<DiscoveryEntry[]> {
	const list = await serverFetch<ApiList>(
		entriesQuery({
			...directoryTypeQuery(input.type),
			category: input.category,
			q: input.q,
			sort: input.sort,
			limit: DIRECTORY_PAGE_SIZE,
			page: input.page,
			withTotal: false,
		})
	);
	return sortDirectoryPage(input.type, list.items.map(toEntry), input.sort);
}
