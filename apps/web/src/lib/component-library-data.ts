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
	description: string;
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
	try {
		return await serverFetch<ComponentLibraryRecord>(
			`/api/entries/component-library/${libraryQuery(slug)}`
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

export async function fetchComponentsForLibrary(
	librarySlug: string
): Promise<ComponentRecord[]> {
	const query = `kind=component&componentLibrarySlug=${libraryQuery(librarySlug)}&limit=200&fields=full`;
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
		pricing: entry.pricing,
		repoUrl: entry.repoUrl,
		screenshots: entry.screenshots ?? [],
		sharedAt: entry.sharedAt,
		sponsored: entry.sponsored,
		tagline: entry.tagline,
		tags: entry.tags ?? [],
	};
}
