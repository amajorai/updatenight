export const TIER_PRICES = {
	pro: { monthly: 9, yearly: 99, yearlyMonthly: 9 },
	studio: { monthly: 29, yearly: 299, yearlyMonthly: 29 },
	team: { perSeatMonthly: 15 },
	projectPack: { oneTime: 19 },
	foundingLifetime: { oneTime: 149 },
} as const;

export const QUOTAS = {
	freeSearchPerDay: 3,
	freeSaveMax: 5,
	foundingLifetimeCap: 500,
	projectPackDays: 30,
	searchCacheTtlSeconds: 60,
	searchDefaultLimit: 24,
} as const;

// Usage limits per tier.
// Free: daily (24h) window. Paid: rolling 5-hour window + weekly cap.
// Lifetime gets pro-level limits (founding deal).
// Cost weights: 1 search = 1 unit, 1 chat = 10 units (reflects ~10× cost difference).
export const TIER_QUOTAS = {
	free: {
		searchWindow: 3,
		searchWindowHours: 24,
		searchWeekly: 10,
		chatWindow: 5,
		chatWindowHours: 24,
		chatWeekly: 20,
		// cost weights for aggregated UI bar
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	pro: {
		searchWindow: 30,
		searchWindowHours: 5,
		searchWeekly: 500,
		chatWindow: 20,
		chatWindowHours: 5,
		chatWeekly: 200,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	lifetime: {
		searchWindow: 30,
		searchWindowHours: 5,
		searchWeekly: 500,
		chatWindow: 20,
		chatWindowHours: 5,
		chatWeekly: 200,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	studio: {
		searchWindow: 150,
		searchWindowHours: 5,
		searchWeekly: 2500,
		chatWindow: 80,
		chatWindowHours: 5,
		chatWeekly: 1000,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
	team: {
		searchWindow: 300,
		searchWindowHours: 5,
		searchWeekly: 5000,
		chatWindow: 150,
		chatWindowHours: 5,
		chatWeekly: 2500,
		searchCostWeight: 1,
		chatCostWeight: 10,
	},
} as const;

export const RETENTION = {
	searchQuotaTtlDays: 7,
	sessionDays: 30,
} as const;

export const EMBEDDING = {
	model: "text-embedding-004",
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

export const SPONSORSHIP_TIERS = {
	starter: { slot: "starter", maxSlots: 5, monthlyPrice: 149, recurring: true },
	newsletter: {
		slot: "newsletter",
		maxSlots: 3,
		monthlyPrice: 349,
		recurring: true,
	},
	platinum: {
		slot: "platinum",
		maxSlots: 1,
		monthlyPrice: 749,
		recurring: true,
	},
	spotlight: {
		slot: "spotlight",
		maxSlots: null,
		price: 299,
		recurring: false,
		durationDays: 30,
	},
} as const;

export type SponsorshipSlot = keyof typeof SPONSORSHIP_TIERS;
