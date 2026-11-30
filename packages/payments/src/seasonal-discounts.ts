/**
 * Keeps the Black Friday and Cyber Monday discount codes in Polar in step
 * with the calendar, and tells checkout which discount to apply.
 *
 * Polar enforces the window through `starts_at` and `ends_at`, so a code that
 * someone types outside its days is refused. The first eligible checkout of
 * each window moves the existing code to that year's dates, which is what
 * makes the deals yearly.
 */

import type { Polar } from "@polar-sh/sdk";
import {
	activeSeasonalDeal,
	SEASONAL_DEAL_PERCENT,
	type SeasonalDeal,
} from "./seasonal-deals.ts";

export type SeasonalDiscountClient = Pick<Polar, "discounts">;

export interface SeasonalDealProducts {
	/** Monthly plans and 30 day listings: 30% off the first payment only. */
	firstMonth: string[];
	/** One-time lifetime plans: 30% off the purchase. */
	lifetime: string[];
}

export interface SeasonalOffer {
	code: SeasonalDeal["code"];
	endsAt: string;
	/** True when a monthly plan or 30 day listing is on offer. */
	firstMonth: boolean;
	lastDay: string;
	/** True when the lifetime plan is on offer. */
	lifetime: boolean;
	name: SeasonalDeal["name"];
	percentOff: number;
	startsAt: string;
}

const BASIS_POINTS = SEASONAL_DEAL_PERCENT * 100;
const MANAGED_BY = "updatenight-seasonal-deals";
const RETRY_AFTER_MS = 5 * 60 * 1000;
const PAGE_SIZE = 100;

// Yearly plans are left out on purpose: a once-only percentage would take 30%
// off a whole year, not off a first month.
const LIFETIME_PRODUCT_KEYS = ["POLAR_PRODUCT_LIFETIME"] as const;
const FIRST_MONTH_PRODUCT_KEYS = [
	"POLAR_PRODUCT_PRO_MONTHLY",
	"POLAR_PRODUCT_STUDIO_MONTHLY",
	"POLAR_PRODUCT_SPONSOR_STARTER",
	"POLAR_PRODUCT_SPONSOR_NEWSLETTER",
	"POLAR_PRODUCT_SPONSOR_PLATINUM",
	"POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
] as const;

type EnvSource = Record<string, string | undefined>;

function readProductIds(source: EnvSource, keys: readonly string[]): string[] {
	const ids: string[] = [];
	for (const key of keys) {
		const value = source[key]?.trim();
		if (value && !ids.includes(value)) {
			ids.push(value);
		}
	}
	return ids;
}

/** The configured Polar products the deals apply to. */
export function seasonalDealProducts(
	source: EnvSource = process.env
): SeasonalDealProducts {
	return {
		lifetime: readProductIds(source, LIFETIME_PRODUCT_KEYS),
		firstMonth: readProductIds(source, FIRST_MONTH_PRODUCT_KEYS),
	};
}

function allDealProductIds(products: SeasonalDealProducts): string[] {
	return [...new Set([...products.lifetime, ...products.firstMonth])];
}

/** What the site may show about the running deal, or null when none runs. */
export function getSeasonalOffer(
	now: Date = new Date(),
	source: EnvSource = process.env
): SeasonalOffer | null {
	const deal = activeSeasonalDeal(now);
	if (!deal) {
		return null;
	}
	const products = seasonalDealProducts(source);
	if (allDealProductIds(products).length === 0) {
		return null;
	}
	return {
		code: deal.code,
		name: deal.name,
		percentOff: deal.percentOff,
		startsAt: deal.startsAt.toISOString(),
		endsAt: deal.endsAt.toISOString(),
		lastDay: deal.lastDay,
		lifetime: products.lifetime.length > 0,
		firstMonth: products.firstMonth.length > 0,
	};
}

type PolarDiscount = Awaited<ReturnType<Polar["discounts"]["get"]>>;

interface SyncedDiscount {
	id: string;
	productIds: Set<string>;
}

async function findDiscountByCode(
	polar: SeasonalDiscountClient,
	code: string,
	organizationId: string | undefined
): Promise<PolarDiscount | null> {
	const pages = await polar.discounts.list({
		limit: PAGE_SIZE,
		...(organizationId ? { organizationId } : {}),
	});
	for await (const page of pages) {
		const match = page.result.items.find(
			(discount) => discount.code?.toUpperCase() === code
		);
		if (match) {
			return match;
		}
	}
	return null;
}

function hasDealTerms(discount: PolarDiscount): boolean {
	return (
		discount.type === "percentage" &&
		discount.duration === "once" &&
		"basisPoints" in discount &&
		discount.basisPoints === BASIS_POINTS
	);
}

function hasDealWindow(discount: PolarDiscount, deal: SeasonalDeal): boolean {
	return (
		discount.startsAt?.getTime() === deal.startsAt.getTime() &&
		discount.endsAt?.getTime() === deal.endsAt.getTime()
	);
}

/**
 * Creates the deal's discount in Polar, or moves the existing one to this
 * year's window. Returns the discount and the products it covers.
 *
 * Products are only ever added. The Polar organization is shared with other
 * products of the company, so anything a person attached to the code by hand
 * stays attached. An empty product list is refused, because Polar reads a
 * discount without products as valid for every product of the organization.
 */
export async function syncSeasonalDiscount(
	polar: SeasonalDiscountClient,
	deal: SeasonalDeal,
	productIds: string[],
	organizationId?: string
): Promise<SyncedDiscount | null> {
	if (productIds.length === 0) {
		return null;
	}
	const existing = await findDiscountByCode(polar, deal.code, organizationId);
	if (!existing) {
		const created = await polar.discounts.create({
			name: `${deal.name} ${deal.percentOff}% off`,
			code: deal.code,
			type: "percentage",
			basisPoints: BASIS_POINTS,
			duration: "once",
			startsAt: deal.startsAt,
			endsAt: deal.endsAt,
			products: productIds,
			metadata: { managed_by: MANAGED_BY },
			...(organizationId ? { organizationId } : {}),
		});
		return { id: created.id, productIds: new Set(productIds) };
	}

	if (!hasDealTerms(existing)) {
		// Someone changed the code's terms in Polar. That is their call: the
		// code is left as it is and is not applied on its own.
		throw new Error(
			`${deal.code} exists in Polar with other terms than ${deal.percentOff}% once`
		);
	}
	const attached = existing.products.map((product) => product.id);
	// A code without products is valid for the whole organization. It already
	// covers these products, and narrowing it is not this code's decision.
	const coversEverything = attached.length === 0;
	const merged = coversEverything
		? productIds
		: [...new Set([...attached, ...productIds])];
	const productsMatch = coversEverything || merged.length === attached.length;
	const windowMatches = hasDealWindow(existing, deal);
	if (windowMatches && productsMatch) {
		return { id: existing.id, productIds: new Set(merged) };
	}

	await polar.discounts.update({
		id: existing.id,
		discountUpdate: {
			...(windowMatches
				? {}
				: { startsAt: deal.startsAt, endsAt: deal.endsAt }),
			...(productsMatch ? {} : { products: merged }),
		},
	});
	return { id: existing.id, productIds: new Set(merged) };
}

interface CacheEntry {
	failedAt?: number;
	promise: Promise<SyncedDiscount | null>;
}

const syncCache = new Map<string, CacheEntry>();

/** Test hook: forget every synced discount. */
export function resetSeasonalDiscountCache(): void {
	syncCache.clear();
}

function syncOncePerWindow(
	polar: SeasonalDiscountClient,
	deal: SeasonalDeal,
	productIds: string[],
	now: Date
): Promise<SyncedDiscount | null> {
	const key = `${deal.code}:${deal.year}:${productIds.join(",")}`;
	const cached = syncCache.get(key);
	if (
		cached &&
		(cached.failedAt === undefined ||
			now.getTime() - cached.failedAt < RETRY_AFTER_MS)
	) {
		return cached.promise;
	}
	const entry: CacheEntry = {
		promise: syncSeasonalDiscount(
			polar,
			deal,
			productIds,
			process.env.POLAR_ORGANIZATION_ID?.trim() || undefined
		).catch((error: unknown) => {
			// A deal that cannot be prepared must never block a sale. The
			// checkout goes on at list price and the sync is tried again later.
			entry.failedAt = now.getTime();
			console.error(
				`[payments] ${deal.code} discount sync failed:`,
				error instanceof Error ? error.message : "unknown error"
			);
			return null;
		}),
	};
	syncCache.set(key, entry);
	return entry.promise;
}

/**
 * The Polar discount to apply to a checkout of `productId` at `now`, or null
 * when no deal runs, the product is not part of it, or Polar is not ready.
 * The caller decides the product; nothing here comes from the buyer.
 */
export async function seasonalDiscountIdFor(
	polar: SeasonalDiscountClient,
	productId: string,
	now: Date = new Date()
): Promise<string | null> {
	const deal = activeSeasonalDeal(now);
	if (!deal) {
		return null;
	}
	const productIds = allDealProductIds(seasonalDealProducts());
	if (!productIds.includes(productId)) {
		return null;
	}
	const synced = await syncOncePerWindow(polar, deal, productIds, now);
	return synced?.productIds.has(productId) ? synced.id : null;
}
