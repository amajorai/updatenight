import type {
	CatalogEntryKind,
	ComponentPreview,
	PricingTier,
} from "@updatenight/types";
import { resolveEntryHref } from "@updatenight/ui/components/entry-card";
import type { NewCatalogCartItem } from "@/src/lib/catalog-cart";

/** A photo of one component's live demo, on the colour around it. */
export interface LibraryPreviewShot {
	background: string;
	name: string;
	url: string;
}

/** The maker of an entry, as the list API embeds it on each item. */
export interface EntryMaker {
	logo?: string;
	name: string;
	slug: string;
	verified?: boolean;
}

/**
 * The maker of an API list item, or null when it has none. Only the fields a
 * card shows are kept, and a maker without a name or slug is no maker, so a
 * card never links to an empty profile address.
 */
export function entryMaker(item: {
	brand?: Partial<EntryMaker> | null;
}): EntryMaker | null {
	const brand = item.brand;
	if (!(brand?.name && brand.slug)) {
		return null;
	}
	return {
		name: brand.name,
		slug: brand.slug,
		...(brand.logo ? { logo: brand.logo } : {}),
		...(brand.verified ? { verified: true } : {}),
	};
}

/** The shape every catalog listing maps API entries into before rendering cards. */
export interface DiscoveryEntry {
	_id: string;
	brand?: EntryMaker | null;
	categories: string[];
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	featured: boolean;
	// Overrides the default link target (publishers).
	href?: string;
	kind: CatalogEntryKind;
	/** A library's component photos (list API `previewShots`); shown instead of its share image. */
	libraryShots?: LibraryPreviewShot[];
	name: string;
	/** A publisher's published news stories, shown on its card when any. */
	newsCount?: number;
	ogImage?: string;
	pricing: PricingTier;
	screenshots?: string[];
	/** When the community shared the entry (ISO date). */
	sharedAt?: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
	// When set, the card renders as a publisher (logo, no save, no pricing).
	variant?: "publisher";
	verified?: boolean;
}

/** Link target for a card: the explicit `href`, else the entry's own page. */
export function entryHref(
	entry: Pick<
		DiscoveryEntry,
		"href" | "kind" | "slug" | "componentLibrarySlug" | "componentSlug"
	>
): string {
	if (entry.href) {
		return entry.href;
	}
	return resolveEntryHref(entry);
}

/** The Stack item for an entry card. */
export function cartItemForEntry(entry: DiscoveryEntry): NewCatalogCartItem {
	return {
		href: entryHref(entry),
		id: `${entry.kind}:${entry._id}`,
		kind: entry.kind,
		name: entry.name,
		tagline: entry.tagline,
	};
}

/** True for a component entry that has its own page (and a live preview). */
export function isComponentPage(
	entry: DiscoveryEntry
): entry is DiscoveryEntry & {
	kind: "component";
	componentLibrarySlug: string;
	componentSlug: string;
} {
	return (
		entry.kind === "component" &&
		Boolean(entry.componentLibrarySlug && entry.componentSlug)
	);
}
