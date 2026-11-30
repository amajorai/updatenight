import type { EntryKind, PricingTier } from "@updatenight/types";

export type ViewMode = "carousel" | "grid" | "list" | "masonry";

export type DiscoveryEntry = {
	_id: string;
	kind: EntryKind;
	slug: string;
	name: string;
	tagline: string;
	pricing: PricingTier;
	categories: string[];
	ogImage?: string;
	sponsored: boolean;
	featured: boolean;
	brand?: { name: string; slug: string; logo?: string } | null;
};

export type DiscoveryCategory = {
	name: string;
	items: DiscoveryEntry[];
};

export type DiscoveryData = {
	newItems: DiscoveryEntry[];
	featuredItems: DiscoveryEntry[];
	categories: DiscoveryCategory[];
	filteredCategory?: string;
	filteredItems?: DiscoveryEntry[];
};
