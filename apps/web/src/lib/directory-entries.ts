import { usableLibraryShots } from "@/src/components/library-shots";
import {
	type DiscoveryEntry,
	type EntryMaker,
	entryMaker,
} from "@/src/lib/catalog-entry";
import { DIRECTORY_TYPES, type DirectoryTypeId } from "@/src/lib/directory";
import { serverFetch } from "@/src/lib/server-api";

/** Cards per page: divides into rows of 2, 3 and 4. */
export const DIRECTORY_PAGE_SIZE = 48;

export interface ApiEntry {
	_id: string;
	/** The maker, embedded by the list API on items that have one. */
	brand?: EntryMaker | null;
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

export interface ApiList {
	items: ApiEntry[];
	pages?: number;
	total?: number;
}

export function entriesQuery(input: {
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
		libraryShots: e.previewShots,
		sharedAt: e.sharedAt,
		sponsored: e.sponsored ?? false,
		featured: e.featured ?? false,
		brand: entryMaker(e),
	};
}

/**
 * Component libraries with photos of their own components lead a page; the
 * rest keep their order, so share images don't stand in for components.
 */
export function sortDirectoryPage(
	type: DirectoryTypeId,
	items: DiscoveryEntry[]
): DiscoveryEntry[] {
	if (type !== "components") {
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
	type: DirectoryTypeId;
}): Promise<DiscoveryEntry[]> {
	const kind = DIRECTORY_TYPES.find((option) => option.id === input.type)?.kind;
	const list = await serverFetch<ApiList>(
		entriesQuery({
			kind,
			category: input.category,
			q: input.q,
			limit: DIRECTORY_PAGE_SIZE,
			page: input.page,
			withTotal: false,
		})
	);
	return sortDirectoryPage(input.type, list.items.map(toEntry));
}
