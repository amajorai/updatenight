import type { CatalogEntryKind, ComponentPreview } from "@updatenight/types";

export interface SearchEntry {
	_id: string;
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
