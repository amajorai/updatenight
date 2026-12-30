export const TIER_PRICES = {
	pro: { monthly: 9, yearly: 99, yearlyMonthly: 9 },
	// Studio and Team are no longer sold. The prices stay for the accounts of
	// people who subscribed before.
	studio: { monthly: 29, yearly: 299, yearlyMonthly: 29 },
	team: { perSeatMonthly: 15 },
	foundingLifetime: { oneTime: 149 },
	// One-time fee for a review of a submitted tool within 48 hours.
	fastTrack: { oneTime: 19 },
} as const;

export const QUOTAS = {
	// Folders a free account may hold. Paid plans have no folder limit.
	freeFolderMax: 3,
	foundingLifetimeCap: 500,
	// Project Pack is no longer sold. Packs already paid still run this long.
	projectPackDays: 30,
	fastTrackReviewHours: 48,
	searchCacheTtlSeconds: 60,
	searchDefaultLimit: 24,
} as const;

// Limits for visitors without an account. Semantic search is close to free
// per use, so it is open, with a limit per IP address and one shared budget
// for the query embeddings that were not served from the cache.
export const ANON_QUOTAS = {
	searchPerHourPerIp: 60,
	uncachedEmbeddingsPerDay: 20_000,
} as const;

export interface TierQuota {
	chatCostWeight: number;
	/** Chats per 24 hours, or null when only the weekly limit applies. */
	chatPerDay: number | null;
	chatPerWeek: number;
	searchCostWeight: number;
	/** Semantic searches per 24 hours. */
	searchPerDay: number;
}

/** Length of the daily window, counted from the first use in it. */
export const QUOTA_WINDOW_HOURS = 24;

// Usage limits per plan: a daily window of 24 hours plus a weekly limit.
// AI chat is the one feature with a real cost per use, so it is the paid
// feature: free accounts get a small weekly trial. Lifetime has the Pro
// limits. Studio and Team are not sold any more and stay for existing
// subscribers, never below Pro.
// Cost weights: 1 search = 1 unit, 1 chat = 10 units.
export const TIER_QUOTAS = {
	free: {
		searchPerDay: 300,
		chatPerDay: null,
		chatPerWeek: 5,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	pro: {
		searchPerDay: 2000,
		chatPerDay: 60,
		chatPerWeek: 300,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	lifetime: {
		searchPerDay: 2000,
		chatPerDay: 60,
		chatPerWeek: 300,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	studio: {
		searchPerDay: 5000,
		chatPerDay: 200,
		chatPerWeek: 1000,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	team: {
		searchPerDay: 10_000,
		chatPerDay: 400,
		chatPerWeek: 2500,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
} as const satisfies Record<string, TierQuota>;

export type PlanTier = keyof typeof TIER_QUOTAS;

/** Plans that can be bought today. Every other plan is legacy or free. */
export const PURCHASABLE_TIERS = ["pro", "lifetime"] as const;
export type PurchasableTier = (typeof PURCHASABLE_TIERS)[number];

export function isPlanTier(value: unknown): value is PlanTier {
	return typeof value === "string" && Object.hasOwn(TIER_QUOTAS, value);
}

/**
 * The limits of a plan. Anything that is not a known plan name gets the free
 * limits, so a missing or damaged value never gives paid limits.
 */
export function tierQuota(tier: unknown): TierQuota {
	return isPlanTier(tier) ? TIER_QUOTAS[tier] : TIER_QUOTAS.free;
}

export const RETENTION = {
	searchQuotaTtlDays: 7,
	sessionDays: 30,
} as const;

export const EMBEDDING = {
	model: "gemini-embedding-2",
	dimensions: 768,
	ivfflatLists: 100,
} as const;

export const CATEGORIES = [
	"agent-framework",
	"typescript",
	"python",
	"llm",
	"embedding",
	"vector-db",
	"rag",
	"mcp-server",
	"cli",
	"sdk",
	"ui",
	"testing",
	"observability",
	"deployment",
	"fine-tuning",
	"data",
	"multimodal",
	"voice",
	"code-gen",
	"search",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const FLAGS = {
	enableR2: false,
	enableDiscordBot: false,
	enableTelegramRelay: false,
} as const;

// The slot keys are stored on sponsorships and in Polar metadata, so they stay
// as they are. Names and prices are what the site shows and sells. With
// showsEntry the place is an entry of the catalog, so it shows nothing until
// the sponsor says which one.
export const SPONSORSHIP_TIERS = {
	starter: {
		slot: "starter",
		name: "Category sponsor",
		// Slots are counted per kind of entry (tool, skill and so on).
		maxSlots: 5,
		perKind: true,
		showsEntry: true,
		monthlyPrice: 199,
		recurring: true,
		hidden: false,
	},
	// Not sold until a newsletter is sent. Existing sponsorships stay valid.
	newsletter: {
		slot: "newsletter",
		name: "Newsletter sponsor",
		maxSlots: 3,
		perKind: false,
		showsEntry: false,
		monthlyPrice: 349,
		recurring: true,
		hidden: true,
	},
	platinum: {
		slot: "platinum",
		name: "Homepage sponsor",
		maxSlots: 1,
		perKind: false,
		showsEntry: false,
		monthlyPrice: 499,
		recurring: true,
		hidden: false,
	},
	spotlight: {
		slot: "spotlight",
		name: "Featured listing",
		maxSlots: null,
		perKind: false,
		showsEntry: true,
		price: 99,
		recurring: false,
		durationDays: 30,
		hidden: false,
	},
} as const;

export type SponsorshipSlot = keyof typeof SPONSORSHIP_TIERS;
