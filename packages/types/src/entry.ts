export type EntryKind = "tool" | "skill" | "mcp";

export type PricingTier =
	| "free"
	| "freemium"
	| "paid"
	| "open-source"
	| "unknown";

export type EntryStatus = "draft" | "published" | "archived";

export interface EntryBody {
	gettingStarted: string;
	keyFeatures: string[];
	limitations: string;
	overview: string;
	useCases: string;
}

export type EntrySourceKind = "github" | "discord" | "text-paste" | "manual";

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
	createdAt: Date;
	description: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured: boolean;
	homepageUrl: string;
	installSnippet?: string;
	kind: EntryKind;
	name: string;
	ogImage?: string;
	priceEstimate?: string;
	pricing: PricingTier;
	pricingNotes?: string;
	publishedAt?: Date;
	repoUrl?: string;
	screenshots: string[];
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
	"_id" | "createdAt" | "updatedAt" | "publishedAt" | "status"
> & {
	status?: EntryStatus;
	needsCategoryReview?: boolean;
	confidence?: number;
};
