import type { CatalogEntryKind, ComponentPreview } from "@updatenight/types";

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
	};
	note?: string;
	tags: string[];
}

export interface CollectionItem {
	_id: string;
	name: string;
}
