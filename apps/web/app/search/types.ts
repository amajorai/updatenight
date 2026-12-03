import type { CatalogEntryKind, ComponentPreview } from "@updatenight/types";
import type { EntryMaker } from "@/src/lib/catalog-entry";

export interface SearchEntry {
	_id: string;
	brand?: EntryMaker | null;
	categories: string[];
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	featured: boolean;
	kind: CatalogEntryKind;
	name: string;
	ogImage?: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	screenshots: string[];
	slug: string;
	sponsored: boolean;
	tagline: string;
	tags?: string[];
}
