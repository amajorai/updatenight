import type {
	CatalogEntryKind,
	ComponentPreview,
	EntryBody,
	PricingTier,
} from "./entry.ts";

// Limits, constants and shapes of the catalog-store manifest. Re-exported by
// catalog-store.ts.

export const CATALOG_STORE_SCHEMA_VERSION = 1 as const;
export const CATALOG_STORE_SOURCE_PREFIX = "catalog-store:";

export const CATALOG_STORE_LIMITS = {
	entries: 5000,
	fileCount: 128,
	filePathBytes: 512,
	fileBytes: 512 * 1024,
	bundleBytes: 2 * 1024 * 1024,
	integrationPlanBytes: 64 * 1024,
} as const;

export interface InstallFile {
	content: string;
	path: string;
}

export interface InstallFileBundle {
	files: InstallFile[];
	integrationPlan?: string;
}

export interface CatalogStoreEntry {
	body?: EntryBody;
	categories: string[];
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	description: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured?: boolean;
	homepageUrl: string;
	installFiles?: InstallFileBundle;
	installSnippet?: string;
	kind: CatalogEntryKind;
	name: string;
	ogImage?: string;
	pricing: PricingTier;
	pricingNotes?: string;
	repoUrl?: string;
	screenshots: string[];
	slug: string;
	tagline: string;
	tags: string[];
}

export interface CatalogStoreManifest {
	entries: CatalogStoreEntry[];
	schemaVersion: typeof CATALOG_STORE_SCHEMA_VERSION;
}
