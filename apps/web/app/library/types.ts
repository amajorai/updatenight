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

/** The kinds of page the browser extension saves, as the library names them. */
export const PAGE_TYPE_LABELS = {
	tool: "Tool",
	repo: "Repo",
	mcp: "MCP server",
	skill: "Skill",
	component: "Component",
	article: "Article",
	news: "News",
	video: "Video",
} as const;

/** A page saved from the browser extension (GET /api/me/library/items). */
export interface LibraryPage {
	_id: string;
	cover: string | null;
	createdAt: string;
	description: string;
	entry: {
		_id: string;
		kind: string;
		slug: string;
		name: string;
		logo: string | null;
	} | null;
	favicon: string | null;
	folder: { _id: string; name: string } | null;
	note: string;
	siteName: string | null;
	tags: string[];
	title: string;
	type: keyof typeof PAGE_TYPE_LABELS;
	url: string;
}

/** How many saved pages each folder holds, and how many are in none. */
export interface PageCounts {
	byFolder: Record<string, number>;
	unfiled: number;
}

export interface LibraryPages {
	items: LibraryPage[];
	nextBefore: string | null;
}
