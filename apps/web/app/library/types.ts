import type { CatalogEntryKind, ComponentPreview } from "@updatenight/types";
import type { EntryMaker } from "@/src/lib/catalog-entry";

export interface SavedEntry {
	_id: string;
	collectionIds: string[];
	createdAt: string;
	entry: {
		_id: string;
		kind: CatalogEntryKind;
		slug: string;
		name: string;
		tagline: string;
		ogImage?: string;
		pricing: string;
		categories: string[];
		sponsored: boolean;
		featured: boolean;
		componentLibrarySlug?: string;
		componentPreview?: ComponentPreview;
		componentSlug?: string;
		brand?: EntryMaker | null;
	};
	note?: string;
	tags: string[];
}

export interface CollectionItem {
	_id: string;
	name: string;
}
