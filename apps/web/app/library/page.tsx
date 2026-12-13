import type { CatalogEntryKind, ComponentPreview } from "@updatenight/types";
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
import { LibraryClient } from "./library-client";
import { listPagesAction } from "./pages-actions";
import type { CollectionItem, LibraryPages, SavedEntry } from "./types";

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

interface ApiSubscription {
	status?: string;
	tier?: string;
}

async function fetchLibraryData(): Promise<{
	saves: SavedEntry[];
	collections: CollectionItem[];
	isPro: boolean;
}> {
	try {
		const [rawSaves, rawCollections, sub] = await Promise.all([
			serverFetch<ApiSave[]>("/api/library"),
			serverFetch<ApiCollection[]>("/api/library/collections"),
			serverFetch<ApiSubscription>("/api/billing/subscription"),
		]);

		const isPro = sub?.status === "active" && sub?.tier !== "free";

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

		return { saves, collections, isPro };
	} catch {
		return { saves: [], collections: [], isPro: false };
	}
}

const NO_PAGES: LibraryPages = { items: [], nextBefore: null };

/** The first saved pages from the browser extension; none when the call fails. */
async function fetchSavedPages(): Promise<LibraryPages> {
	const answer = await listPagesAction({});
	return answer.ok
		? { items: answer.items, nextBefore: answer.nextBefore }
		: NO_PAGES;
}

export default async function LibraryPage() {
	const session = await getServerSession();

	if (!session) {
		return (
			<LibraryClient
				authenticated={false}
				initialCollections={[]}
				isPro={false}
				pages={NO_PAGES}
				saves={[]}
			/>
		);
	}

	const [{ saves, collections, isPro }, pages] = await Promise.all([
		fetchLibraryData(),
		fetchSavedPages(),
	]);

	return (
		<LibraryClient
			authenticated={true}
			initialCollections={collections}
			isPro={isPro}
			pages={pages}
			saves={saves}
		/>
	);
}
