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

export const RETENTION = {
	searchQuotaTtlDays: 7,
	sessionDays: 30,
} as const;

export const EMBEDDING = {
	model: "text-embedding-3-small",
	dimensions: 1536,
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
