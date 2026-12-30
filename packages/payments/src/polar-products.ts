import {
	isPlanTier,
	type PurchasableTier,
	type SponsorshipSlot,
} from "@updatenight/config";
import type { Tier } from "@updatenight/types";
import { setting } from "./polar-client.ts";
import type { WebhookData } from "./polar-events.ts";

export type BillingPeriod = "monthly" | "yearly";

// The plans that can be bought and the setting that names each Polar product.
// A plan or period that is not in this table cannot be checked out, whatever
// product ids the environment holds. Studio and Team are no longer sold.
export const CHECKOUT_PRODUCT_KEYS: Record<
	PurchasableTier,
	Partial<Record<BillingPeriod, string>>
> = {
	pro: { monthly: "POLAR_PRODUCT_PRO_MONTHLY", yearly: "POLAR_PRODUCT_PRO" },
	lifetime: { yearly: "POLAR_PRODUCT_LIFETIME" },
};

// Which plan a configured Polar product gives. Studio and Team stay here so
// existing subscribers keep their plan when their subscription renews.
const PRODUCT_TIER_KEYS: [string, Exclude<Tier, "free">][] = [
	["POLAR_PRODUCT_PRO", "pro"],
	["POLAR_PRODUCT_PRO_MONTHLY", "pro"],
	["POLAR_PRODUCT_STUDIO", "studio"],
	["POLAR_PRODUCT_STUDIO_MONTHLY", "studio"],
	["POLAR_PRODUCT_TEAM", "team"],
	["POLAR_PRODUCT_LIFETIME", "lifetime"],
];

// The setting that names the Polar product of each sponsor placement.
export const SPONSORSHIP_PRODUCT_KEYS: Record<SponsorshipSlot, string> = {
	starter: "POLAR_PRODUCT_SPONSOR_STARTER",
	newsletter: "POLAR_PRODUCT_SPONSOR_NEWSLETTER",
	platinum: "POLAR_PRODUCT_SPONSOR_PLATINUM",
	spotlight: "POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
};

// The paid plan a Polar product stands for, or null when the product is not
// one of this site's plans. A configured product id decides first, then the
// `tier` in the product's metadata when it names a known paid plan. There is
// no default: an event for anything else gives no plan.
export function paidTierOfProduct(
	data: WebhookData
): Exclude<Tier, "free"> | null {
	const productId = data.product?.id ?? data.product_id;
	if (productId) {
		for (const [key, tier] of PRODUCT_TIER_KEYS) {
			if (setting(key) === productId) {
				return tier;
			}
		}
	}
	const named = data.product?.metadata?.tier;
	return isPlanTier(named) && named !== "free" ? named : null;
}
