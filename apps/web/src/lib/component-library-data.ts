import { permanentRedirect } from "next/navigation";
import type {
	ComponentCardData,
	ComponentLibraryCardData,
} from "@/src/components/component-gallery";
import { isNotFoundError } from "@/src/lib/api-error";
import { serverFetch } from "@/src/lib/server-api";

export interface ComponentLibraryRecord extends ComponentLibraryCardData {
	description: string;
	docsUrl?: string;
	homepageUrl: string;
	repoUrl?: string;
	tags: string[];
}

export interface ComponentRecord extends ComponentCardData {
	body?: {
		keyFeatures?: string[];
		limitations?: string;
		overview?: string;
		useCases?: string;
	};
	/** When the sync last saw the component appear or change (ISO date). */
	componentChangedAt?: string;
	description: string;
	/** False while the page has too little of its own for search engines. */
	indexable?: boolean;
	installSnippet?: string;
	pricing: string;
	slug: string;
	tags: string[];
}

interface ComponentListResponse {
	items: ComponentRecord[];
	pages: number;
}

function libraryQuery(slug: string): string {
	return encodeURIComponent(slug);
}

export async function fetchComponentLibraries(): Promise<
	ComponentLibraryRecord[]
> {
	// Failures propagate so the page shows the error state, not an empty list.
	const response = await serverFetch<{ items: ComponentLibraryRecord[] }>(
		"/api/entries?kind=component-library&limit=200"
	);
	return response.items;
}

export async function fetchComponentLibrary(
	slug: string
): Promise<ComponentLibraryRecord | null> {
	let library: ComponentLibraryRecord;
	try {
		library = await serverFetch<ComponentLibraryRecord>(
			`/api/entries/component-library/${libraryQuery(slug)}`
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
	// A duplicate merged into another library: its page moves there.
	if (library.slug && library.slug !== slug) {
		permanentRedirect(`/libraries/${encodeURIComponent(library.slug)}`);
	}
	return library;
}

/**
 * Every published component of a library: newest in the catalog first, or
 * last changed first when asked.
 */
export async function fetchComponentsForLibrary(
	librarySlug: string,
	sort: "newest" | "updated" = "newest"
): Promise<ComponentRecord[]> {
	const order = sort === "updated" ? "&sort=updated" : "";
	const query = `kind=component&componentLibrarySlug=${libraryQuery(librarySlug)}&limit=200&fields=full${order}`;
	const firstPage = await serverFetch<ComponentListResponse>(
		`/api/entries?${query}`
	);
	const laterPages = await Promise.all(
		Array.from({ length: Math.max(firstPage.pages - 1, 0) }, (_, index) =>
			serverFetch<ComponentListResponse>(
				`/api/entries?${query}&page=${index + 2}`
			)
		)
	);
	return [firstPage, ...laterPages].flatMap((page) => page.items);
}

export async function fetchComponentPage(
	librarySlug: string,
	componentSlug: string
): Promise<ComponentRecord | null> {
	try {
		const entry = await serverFetch<ComponentRecord>(
			`/api/entries/component/${libraryQuery(librarySlug)}/${libraryQuery(componentSlug)}`
		);
		return { ...entry, componentLibrarySlug: librarySlug };
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

export function mapComponentRecord(
	entry: ComponentRecord,
	librarySlug: string
): ComponentCardData {
	return {
		_id: entry._id,
		changedAt: entry.componentChangedAt,
		componentLibrarySlug: librarySlug,
		componentPreview: entry.componentPreview,
		componentSlug: entry.componentSlug,
		categories: entry.categories ?? [],
		description: entry.description ?? "",
		featured: entry.featured,
		docsUrl: entry.docsUrl,
		homepageUrl: entry.homepageUrl,
		name: entry.name,
		ogImage: entry.ogImage,
		logo: entry.logo,
		origin: entry.origin,
		pricing: entry.pricing,
		repoUrl: entry.repoUrl,
		screenshots: entry.screenshots ?? [],
		sharedAt: entry.sharedAt,
		sponsored: entry.sponsored,
		tagline: entry.tagline,
		tags: entry.tags ?? [],
	};
}
