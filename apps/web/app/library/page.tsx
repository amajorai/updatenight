import type {
	CatalogEntryKind,
	ComponentPreview,
	SavedItemsPage,
} from "@updatenight/types";
import type { Metadata } from "next";

import { getServerSession } from "@/src/lib/auth-server";
import {
	type EntryMaker,
	entryGithub,
	entryMaker,
	entryOwnLogo,
} from "@/src/lib/catalog-entry";
import { placeName } from "@/src/lib/names";
import { serverFetch } from "@/src/lib/server-api";
import { NO_PAGE_COUNTS, toPageCounts } from "./folder-counts";
import { LibraryClient } from "./library-client";
import { listPagesAction } from "./pages-actions";
import { NO_SAVED_ITEMS, SAVED_ITEMS_PART } from "./saved-items-part";
import type {
	CollectionItem,
	LibraryPages,
	PageCounts,
	SavedEntry,
} from "./types";

export const metadata: Metadata = {
	title: placeName("/library"),
};

interface ApiSave {
	_id: string;
	collectionIds?: string[];
	createdAt: string;
	entryId: {
		_id: string;
		kind: CatalogEntryKind;
		slug: string;
		name: string;
		tagline: string;
		ogImage?: string;
		pricing?: string;
		categories?: string[];
		sponsored?: boolean;
		featured?: boolean;
		parentLibraryId?: string;
		componentLibrarySlug?: string;
		componentPreview?: ComponentPreview;
		componentSlug?: string;
		brand?: EntryMaker | null;
	};
	note?: string;
	tags?: string[];
}

interface ApiCollection {
	_id: string;
	name: string;
}

/** The saves and folders, or null when they could not be loaded. */
async function fetchLibraryData(): Promise<{
	saves: SavedEntry[];
	collections: CollectionItem[];
} | null> {
	try {
		const [rawSaves, rawCollections] = await Promise.all([
			serverFetch<ApiSave[]>("/api/library"),
			serverFetch<ApiCollection[]>("/api/library/collections"),
		]);

		const saves: SavedEntry[] = rawSaves
			.filter((s) => s.entryId)
			.map((s) => ({
				_id: s._id,
				note: s.note,
				tags: s.tags ?? [],
				collectionIds: s.collectionIds ?? [],
				createdAt: s.createdAt,
				entry: {
					_id: s.entryId._id,
					kind: s.entryId.kind,
					slug: s.entryId.slug,
					name: s.entryId.name,
					tagline: s.entryId.tagline,
					ogImage: s.entryId.ogImage,
					logo: entryOwnLogo(s.entryId),
					github: entryGithub(s.entryId),
					pricing: s.entryId.pricing ?? "free",
					categories: s.entryId.categories ?? [],
					sponsored: s.entryId.sponsored ?? false,
					featured: s.entryId.featured ?? false,
					parentLibraryId: s.entryId.parentLibraryId,
					componentLibrarySlug: s.entryId.componentLibrarySlug,
					componentPreview: s.entryId.componentPreview,
					componentSlug: s.entryId.componentSlug,
					brand: entryMaker(s.entryId),
				},
			}));

		const collections: CollectionItem[] = rawCollections.map((c) => ({
			_id: c._id,
			name: c.name,
		}));

		return { saves, collections };
	} catch {
		return null;
	}
}

const NO_PAGES: LibraryPages = { items: [], nextBefore: null };

/** The first saved pages from the browser extension; null when the call fails. */
async function fetchSavedPages(): Promise<LibraryPages | null> {
	const answer = await listPagesAction({});
	return answer.ok
		? { items: answer.items, nextBefore: answer.nextBefore }
		: null;
}

/** The first saved posts and stories; null when the call fails. */
async function fetchSavedItems(): Promise<SavedItemsPage | null> {
	try {
		return await serverFetch<SavedItemsPage>(
			`/api/library/items?limit=${SAVED_ITEMS_PART}`
		);
	} catch {
		return null;
	}
}

/** How many saved pages the folders hold. Saved works without it too. */
async function fetchPageCounts(): Promise<PageCounts> {
	try {
		return toPageCounts(await serverFetch("/api/me/folders"));
	} catch {
		return NO_PAGE_COUNTS;
	}
}

export default async function LibraryPage() {
	const session = await getServerSession();

	if (!session) {
		return (
			<LibraryClient
				authenticated={false}
				initialCollections={[]}
				items={NO_SAVED_ITEMS}
				pageCounts={NO_PAGE_COUNTS}
				pages={NO_PAGES}
				saves={[]}
			/>
		);
	}

	const [library, pages, pageCounts, items] = await Promise.all([
		fetchLibraryData(),
		fetchSavedPages(),
		fetchPageCounts(),
		fetchSavedItems(),
	]);

	return (
		<LibraryClient
			authenticated={true}
			initialCollections={library?.collections ?? []}
			items={items}
			pageCounts={pageCounts}
			pages={pages}
			saves={library?.saves ?? null}
		/>
	);
}
