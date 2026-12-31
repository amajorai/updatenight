import {
	ANON_QUOTAS,
	isPlanTier,
	type PlanTier,
	QUOTAS,
	TIER_PRICES,
	TIER_QUOTAS,
} from "./constants.ts";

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

const FREE_SEARCHES = `${count.format(TIER_QUOTAS.free.searchPerDay)} searches/day`;
const FREE_CHATS = `${TIER_QUOTAS.free.chatPerWeek} AI chats/week`;

/** The limits of a free account in one line, as the account page shows them. */
export const FREE_LIMITS_SUMMARY = `${FREE_SEARCHES} · ${FREE_CHATS}`;

/** The search description of the pricing page, for meta tags. */
export const PRICING_DESCRIPTION = `The catalog is always free. Pro raises search to ${count.format(TIER_QUOTAS.pro.searchPerDay)} a day and adds ${TIER_QUOTAS.pro.chatPerDay} AI chats a day, from US${PRO_FROM_PER_DAY}.`;

/**
 * The line an upgrade prompt shows when no other reason is given: the free
 * search limit and what Pro costs at its lowest.
 */
export function freePlanUpgradeReason(): string {
	return `Free plan: ${count.format(TIER_QUOTAS.free.searchPerDay)} searches per day. Pro gives ${count.format(TIER_QUOTAS.pro.searchPerDay)} from US${PRO_FROM_PER_DAY}, billed yearly.`;
}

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
 * every price and limit comes from constants.ts, so the page cannot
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
			FREE_SEARCHES,
			FREE_CHATS,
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

// Studio and Team are not sold any more, but people who kept them still rank
// above Pro, so a plan card never offers them an "upgrade" to Pro.
const PLAN_RANK: Record<PlanTier, number> = {
	free: 0,
	pro: 1,
	lifetime: 1,
	studio: 2,
	team: 3,
};

function rankOf(userTier: string | null): number {
	return isPlanTier(userTier) ? PLAN_RANK[userTier] : PLAN_RANK.free;
}

export interface PlanCta {
	disabled: boolean;
	label: string;
}

/**
 * The button label of a plan card. `userTier` is the plan of the signed-in
 * visitor, or null when nobody is signed in. An unknown plan name ranks as
 * Free, the same rule the quotas follow. Lifetime never ends, so there is no
 * way down from it.
 */
export function planCta(
	tier: Pick<PricingTier, "cta" | "key">,
	userTier: string | null
): PlanCta {
	if (!userTier) {
		return { label: tier.cta, disabled: false };
	}
	const cardRank = PLAN_RANK[tier.key];
	const userRank = rankOf(userTier);
	if (cardRank === userRank) {
		return { label: "Current plan", disabled: true };
	}
	if (cardRank > userRank) {
		return { label: "Upgrade", disabled: false };
	}
	if (userTier === "lifetime") {
		return { label: "Included", disabled: true };
	}
	return { label: "Downgrade", disabled: false };
}

/**
 * Where the button of a plan card leads, or null when it starts a checkout.
 * A visitor signs in first. A member who goes down to a smaller plan does that
 * on the account page, where the subscription is managed: a checkout would
 * start a second one.
 */
export function planCtaHref(
	tier: Pick<PricingTier, "key">,
	userTier: string | null,
	signedIn: boolean
): string | null {
	if (!signedIn) {
		return tier.key === "free" ? "/login" : "/login?redirect=/pricing";
	}
	if (tier.key === "free" || rankOf(userTier) > PLAN_RANK[tier.key]) {
		return "/account";
	}
	return null;
}

export interface PricingFaqItem {
	a: string;
	q: string;
}

/**
 * The common questions under the plans. Numbers come from the same config as
 * the cards, so an answer can never promise other limits than the plans.
 */
export const PRICING_FAQ: readonly PricingFaqItem[] = [
	{
		q: "Monthly vs yearly: what's the difference?",
		a: `Same features either way. Yearly is US$${pro.yearly} instead of US$${pro.monthly * MONTHS_PER_YEAR} for twelve months, ${YEARLY_SAVING_PERCENT}% less. Monthly is flexible with no long-term commitment.`,
	},
	{
		q: "What is the refund policy?",
		a: "Full refund within 7 days, no questions asked. Email hello@updatenight.com.",
	},
	{
		q: "Will the catalog ever go behind a paywall?",
		a: `No. The catalog and news timeline are always free and public. Pro pays for what costs us per use: ${TIER_QUOTAS.pro.chatPerDay} AI chats/day instead of ${TIER_QUOTAS.free.chatPerWeek}/week, ${count.format(TIER_QUOTAS.pro.searchPerDay)} searches/day instead of ${count.format(TIER_QUOTAS.free.searchPerDay)}, and unlimited library folders.`,
	},
	{
		q: "Can I cancel any time?",
		a: "Yes. Cancel from your account page. Access continues until the end of the billing period.",
	},
	{
		q: "Do I need an account to browse?",
		a: `No. The catalog is fully public, and search works without an account up to ${ANON_QUOTAS.searchPerHourPerIp} searches an hour. A free account adds your library and AI chat.`,
	},
];
