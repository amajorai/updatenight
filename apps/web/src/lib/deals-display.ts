/**
 * Deal order, the campaign shown by default, the countdown, outbound links,
 * dates and share links of the public /deals page.
 */
import type { DealFeaturedTier, DealKind } from "@updatenight/types/deals";
import type { CampaignView, DealView } from "./deals-filters";

const TIER_RANK: Record<DealFeaturedTier, number> = {
	hero: 0,
	pass: 1,
	featured: 2,
	none: 3,
};

function newestTime(deal: Pick<DealView, "createdAt" | "startsAt">): number {
	const time = Date.parse(deal.createdAt ?? deal.startsAt);
	return Number.isNaN(time) ? 0 : time;
}

/**
 * Public order, the same as the API: hero, pass, featured, then the rest,
 * newest first inside each tier, id as the last tie breaker so the order
 * never depends on the input order.
 */
export function compareDeals(
	a: Pick<DealView, "_id" | "createdAt" | "featured" | "startsAt">,
	b: Pick<DealView, "_id" | "createdAt" | "featured" | "startsAt">
): number {
	const tier = TIER_RANK[a.featured] - TIER_RANK[b.featured];
	if (tier !== 0) {
		return tier;
	}
	const time = newestTime(b) - newestTime(a);
	if (time !== 0) {
		return time;
	}
	if (a._id === b._id) {
		return 0;
	}
	return a._id < b._id ? 1 : -1;
}

export function sortDeals<T extends DealView>(deals: readonly T[]): T[] {
	return [...deals].sort(compareDeals);
}

/** Paid hero deals go to the CampaignHero slot, the rest to the grid. */
export function splitHeroDeals(deals: readonly DealView[]): {
	grid: DealView[];
	hero: DealView[];
} {
	const sorted = sortDeals(deals);
	return {
		hero: sorted.filter((deal) => deal.featured === "hero"),
		grid: sorted.filter((deal) => deal.featured !== "hero"),
	};
}

function campaignTime(value: string): number {
	const time = Date.parse(value);
	return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

/**
 * The campaign the page shows: the one in the URL when it exists, else the
 * open campaign that started first, else the next upcoming one. Closed or
 * ended campaigns are only shown when the URL asks for them.
 */
export function pickCampaign(
	campaigns: readonly CampaignView[],
	slug: string | undefined,
	now: Date
): CampaignView | undefined {
	if (slug) {
		const asked = campaigns.find((campaign) => campaign.slug === slug);
		if (asked) {
			return asked;
		}
	}
	const nowTime = now.getTime();
	const byStart = [...campaigns].sort(
		(a, b) => campaignTime(a.startsAt) - campaignTime(b.startsAt)
	);
	const open = byStart.find(
		(campaign) =>
			campaign.status === "open" && campaignTime(campaign.endsAt) > nowTime
	);
	if (open) {
		return open;
	}
	return byStart.find(
		(campaign) =>
			campaign.status === "upcoming" &&
			campaignTime(campaign.startsAt) > nowTime
	);
}

export interface Countdown {
	days: number;
	hours: number;
	minutes: number;
}

/** Whole days, hours and minutes until `target`, never negative. */
export function countdownTo(target: string, now: Date): Countdown {
	const ms = Math.max(0, Date.parse(target) - now.getTime());
	const totalMinutes = Number.isNaN(ms) ? 0 : Math.floor(ms / 60_000);
	return {
		days: Math.floor(totalMinutes / 1440),
		hours: Math.floor((totalMinutes % 1440) / 60),
		minutes: totalMinutes % 60,
	};
}

export function formatCountdown({ days, hours, minutes }: Countdown): string {
	const parts: string[] = [];
	if (days > 0) {
		parts.push(`${days} ${days === 1 ? "day" : "days"}`);
	}
	if (hours > 0) {
		parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
	}
	if (days === 0) {
		parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
	}
	return parts.join(" ");
}

/**
 * Where the deal link goes: the affiliate link when there is one, else the
 * deal page. Paid or affiliate links are marked sponsored for search engines.
 * The referrer is kept, so merchants see the visit came from Update Night.
 */
export function dealOutbound(
	deal: Pick<DealView, "affiliateUrl" | "dealUrl" | "featured">
): { href: string; rel: string } {
	const affiliate = httpUrl(deal.affiliateUrl);
	const href = affiliate ?? httpUrl(deal.dealUrl) ?? "#";
	const paid = deal.featured !== "none" || Boolean(affiliate);
	return { href, rel: paid ? "sponsored noopener" : "noopener" };
}

const HTTP_URL = /^https?:\/\//i;

/** The URL when it is http or https, so a stored link can never run script. */
function httpUrl(value: string | undefined): string | undefined {
	return value && HTTP_URL.test(value.trim()) ? value.trim() : undefined;
}

/** Name and logo of the merchant: the catalog entry's when there is one. */
export function dealMerchant(deal: Pick<DealView, "entry" | "merchantName">): {
	logo?: string;
	name: string;
} {
	return {
		name: deal.entry?.name || deal.merchantName,
		logo: deal.entry?.logo,
	};
}

const dealDateFormat = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});

/** "12 Dec 2026", or "" for a missing or broken date. */
export function formatDealDate(value: string | undefined): string {
	if (!value) {
		return "";
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? "" : dealDateFormat.format(time);
}

export const DEAL_KIND_LABELS: Record<DealKind, string> = {
	software: "Software",
	shop: "Shops",
};

export type ShareTarget = "x" | "linkedin" | "whatsapp" | "telegram";

/** Share URLs of the networks the share menu offers. */
export function shareLinks(
	url: string,
	text: string
): Record<ShareTarget, string> {
	const u = encodeURIComponent(url);
	const t = encodeURIComponent(text);
	return {
		x: `https://x.com/intent/post?text=${t}&url=${u}`,
		linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
		whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
		telegram: `https://t.me/share/url?url=${u}&text=${t}`,
	};
}

/** The HTML id of a deal card, so a shared link can point at one deal. */
export function dealAnchorId(deal: Pick<DealView, "_id">): string {
	return `deal-${deal._id}`;
}
