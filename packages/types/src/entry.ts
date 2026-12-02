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
	/**
	 * background: the hex colour around a photo of the live demo, so the card
	 * can show the whole photo on a matching fill instead of cropping it.
	 */
	| { background?: string; type: "image"; url: string }
	| { type: "video"; url: string };

/**
 * Where the components of a library were found. "none" is a library where
 * no source found any; "ai" is the operator-only AI fallback.
 */
export const COMPONENT_SOURCES = [
	"registry",
	"sitemap",
	"html",
	"tree",
	"ai",
	"none",
] as const;

export type ComponentSource = (typeof COMPONENT_SOURCES)[number];

/**
 * "unavailable": the repository is gone or private. "invalid": the repoUrl
 * is not a repository URL (a catalog data problem, no request is made).
 */
export const GITHUB_WATCH_STATUSES = [
	"ok",
	"unavailable",
	"error",
	"invalid",
] as const;

export type GithubWatchStatus = (typeof GITHUB_WATCH_STATUSES)[number];

export interface EntryGithubWatch {
	changedAt?: Date;
	checkedAt?: Date;
	defaultBranch?: string;
	error?: string;
	headSha?: string;
	owner: string;
	repo: string;
	status?: GithubWatchStatus;
}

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
	| "manual"
	| "feed"
	| "trending";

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
	/** Published components of a library, in list and detail responses. */
	componentCount?: number;
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	componentSource?: ComponentSource;
	componentSyncedAt?: Date;
	componentSyncNote?: string;
	/** When the covers stage last checked the cover. */
	coverCheckedAt?: Date;
	coverSource?: CoverSource;
	createdAt: Date;
	description: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured: boolean;
	/**
	 * GitHub watch state. List responses carry only `changedAt`, the time
	 * the repository last got new commits.
	 */
	github?: Partial<EntryGithubWatch>;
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
