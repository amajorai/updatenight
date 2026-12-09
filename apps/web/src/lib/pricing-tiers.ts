import { QUOTAS, TIER_PRICES, TIER_QUOTAS } from "@updatenight/config";

const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;
const MONTHS_PER_YEAR = 12;

const count = new Intl.NumberFormat("en-US");

/** A US dollar amount spread over days, as "$0.30/day". */
function perDay(total: number, days: number): string {
	return `$${(total / days).toFixed(2)}/day`;
}

const pro = TIER_PRICES.pro;

/** Whole percent saved by paying Pro yearly instead of twelve months. */
export const YEARLY_SAVING_PERCENT = Math.round(
	(1 - pro.yearly / (pro.monthly * MONTHS_PER_YEAR)) * 100
);

/** The lowest daily price of Pro, billed yearly. */
export const PRO_FROM_PER_DAY = perDay(pro.yearly, DAYS_PER_YEAR);

export const LIFETIME_CAP = QUOTAS.foundingLifetimeCap;

export const LIFETIME_SUMMARY = `$${TIER_PRICES.foundingLifetime.oneTime} one-time · Pro limits (${count.format(TIER_QUOTAS.lifetime.searchPerDay)} searches/day · ${TIER_QUOTAS.lifetime.chatPerDay} AI chats/day) · Founding badge`;

export interface PricingTier {
	accent: boolean;
	cta: string;
	description: string;
	features: readonly string[];
	key: "free" | "pro";
	monthly: { price: number; subtext: string | null };
	name: string;
	yearly: { price: number; subtext: string | null };
}

/**
 * The plans on the pricing page. Only plans that are sold today appear, and
 * every price and limit comes from @updatenight/config, so the page cannot
 * drift from what checkout charges and what the quotas allow.
 */
export const PRICING_TIERS: readonly PricingTier[] = [
	{
		key: "free",
		name: "Free",
		monthly: { price: 0, subtext: null },
		yearly: { price: 0, subtext: null },
		description: "Browse the full catalog. No account needed.",
		features: [
			"Full catalog and news",
			`${count.format(TIER_QUOTAS.free.searchPerDay)} searches/day`,
			`${TIER_QUOTAS.free.chatPerWeek} AI chats/week`,
			"Unlimited library saves",
			`${QUOTAS.freeFolderMax} library folders`,
		],
		cta: "Start free",
		accent: false,
	},
	{
		key: "pro",
		name: "Pro",
		monthly: {
			price: pro.monthly,
			subtext: perDay(pro.monthly, DAYS_PER_MONTH),
		},
		yearly: {
			price: pro.yearly,
			subtext: `${PRO_FROM_PER_DAY} · save ${YEARLY_SAVING_PERCENT}%`,
		},
		description: "More search, daily AI chat, and no folder limit.",
		features: [
			"Everything in Free",
			`${count.format(TIER_QUOTAS.pro.searchPerDay)} searches/day`,
			`${TIER_QUOTAS.pro.chatPerDay} AI chats/day`,
			"Unlimited library folders",
		],
		cta: "Get Pro",
		accent: true,
	},
];
