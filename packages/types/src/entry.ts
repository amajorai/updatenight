export const ENTRY_KINDS = ["tool", "skill", "mcp"] as const;
export const COMPONENT_ENTRY_KINDS = [
	"component-library",
	"component",
] as const;
export const CATALOG_ENTRY_KINDS = [
	...ENTRY_KINDS,
	...COMPONENT_ENTRY_KINDS,
] as const;

export type EntryKind = (typeof ENTRY_KINDS)[number];
export type ComponentEntryKind = (typeof COMPONENT_ENTRY_KINDS)[number];
export type CatalogEntryKind = (typeof CATALOG_ENTRY_KINDS)[number];

export const COMPONENT_DEMO_IDS = [
	"accordion",
	"alert",
	"badge",
	"button",
	"card",
	"input",
	"progress",
	"switch",
	"tabs",
] as const;

export type ComponentDemoId = (typeof COMPONENT_DEMO_IDS)[number];

export type ComponentPreview =
	| { demoId: ComponentDemoId; type: "demo" }
	| { type: "image"; url: string }
	| { type: "video"; url: string };

export type PricingTier =
	| "free"
	| "freemium"
	| "paid"
	| "open-source"
	| "unknown";

export type EntryStatus = "draft" | "published" | "archived";

/**
 * Where the cover of an entry came from: a screenshot of the project's own
 * website, the site's og:image, a large README image, the GitHub preview
 * card as the last resort, or `pending` until a screenshot can be taken.
 */
export const COVER_SOURCES = [
	"screenshot",
	"og",
	"readme",
	"github-card",
	"pending",
] as const;

export type CoverSource = (typeof COVER_SOURCES)[number];

export interface EntryBody {
	gettingStarted: string;
	keyFeatures: string[];
	limitations: string;
	overview: string;
	useCases: string;
}

export type EntrySourceKind =
	| "github"
	| "discord"
	| "telegram"
	| "text-paste"
	| "component-library"
	| "manual";

export interface Brand {
	_id: string;
	createdAt: Date;
	description?: string;
	logo?: string;
	name: string;
	orgId?: string;
	slug: string;
	updatedAt: Date;
	verified: boolean;
	website?: string;
}

export interface Entry {
	_id: string;
	addedBy?: string;
	body?: EntryBody;
	brand?: Pick<Brand, "_id" | "name" | "slug" | "logo">;
	brandId?: string;
	categories: string[];
	/** End of a running category placement, when the entry has one. */
	categorySponsorUntil?: Date;
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	/** When the covers stage last checked the cover. */
	coverCheckedAt?: Date;
	coverSource?: CoverSource;
	createdAt: Date;
	description: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured: boolean;
	homepageUrl: string;
	installSnippet?: string;
	kind: CatalogEntryKind;
	name: string;
	ogImage?: string;
	parentLibraryId?: string;
	priceEstimate?: string;
	pricing: PricingTier;
	pricingNotes?: string;
	publishedAt?: Date;
	repoUrl?: string;
	screenshots: string[];
	/** When the link was first shared on Discord or Telegram. */
	sharedAt?: Date;
	slug: string;
	source: { kind: EntrySourceKind; ref?: string };
	sponsored: boolean;
	sponsoredUntil?: Date;
	status: EntryStatus;
	tagline: string;
	tags: string[];
	updatedAt: Date;
}

export type EntryDraft = Omit<
	Entry,
	"_id" | "createdAt" | "kind" | "publishedAt" | "status" | "updatedAt"
> & {
	kind: EntryKind;
	status?: EntryStatus;
	needsCategoryReview?: boolean;
	confidence?: number;
};
