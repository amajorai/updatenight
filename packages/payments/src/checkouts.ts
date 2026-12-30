import type { Polar } from "@polar-sh/sdk";
import {
	DEAL_SLOT_TIERS,
	type DealSlot,
	dealsCheckoutEnabled,
	isDealSlot,
	PURCHASABLE_TIERS,
	type PurchasableTier,
	SPONSORSHIP_TIERS,
	type SponsorshipSlot,
} from "@updatenight/config";
import { env } from "@updatenight/env/server";
import {
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
} from "./checkout-errors.ts";
import { DEAL_SLOT_EVENT_TYPE } from "./deal-slots.ts";
import { getClient, setting } from "./polar-client.ts";
import {
	type BillingPeriod,
	CHECKOUT_PRODUCT_KEYS,
	SPONSORSHIP_PRODUCT_KEYS,
} from "./polar-products.ts";
import { referralDiscountFor } from "./referral-rewards.ts";
import { seasonalDiscountIdFor } from "./seasonal-discounts.ts";
import { isSponsorshipSlot } from "./sponsored-entries.ts";

type CheckoutInput = Parameters<Polar["checkouts"]["create"]>[0];

/**
 * Creates a checkout for one product and applies the running Black Friday or
 * Cyber Monday discount when the product is part of it. The server picks the
 * discount from the product; the buyer sends neither a code nor a price.
 */
async function createProductCheckout(
	polar: Polar,
	productId: string,
	input: Omit<CheckoutInput, "discountId" | "products">,
	referralDiscountId: string | null = null
): Promise<{ url: string }> {
	// The discount of a referred user comes first. It is picked on the server
	// from the buyer's referral, never from the request.
	if (referralDiscountId) {
		try {
			return await polar.checkouts.create({
				...input,
				products: [productId],
				discountId: referralDiscountId,
			});
		} catch {
			// A discount that Polar refuses must never block the sale.
		}
	}
	const discountId = await seasonalDiscountIdFor(polar, productId);
	if (discountId) {
		try {
			return await polar.checkouts.create({
				...input,
				products: [productId],
				discountId,
			});
		} catch {
			// A discount that Polar refuses must never block the sale.
		}
	}
	return polar.checkouts.create({ ...input, products: [productId] });
}

/**
 * Starts the checkout of a plan for a signed-in user. Only the plans in
 * PURCHASABLE_TIERS can be bought. The product comes from the server's
 * settings, never from the request.
 */
export async function createCheckout(
	userId: string,
	tier: string,
	period: BillingPeriod = "yearly"
): Promise<{ url: string }> {
	if (!(PURCHASABLE_TIERS as readonly string[]).includes(tier)) {
		throw new CheckoutNotAvailableError("This plan is not for sale.");
	}
	const productKey = CHECKOUT_PRODUCT_KEYS[tier as PurchasableTier][period];
	if (!productKey) {
		throw new CheckoutNotAvailableError(
			"This plan is not sold with that billing period."
		);
	}
	const productId = setting(productKey);
	if (!productId) {
		throw new CheckoutNotConfiguredError(
			"Checkout is not configured for this plan."
		);
	}
	const polar = getClient();

	// Polar puts the order on an existing customer of the email typed at
	// checkout, and keeps that customer's external id (none, or another
	// account's). The metadata names the account that pays, so the plan
	// reaches it anyway: Polar copies it to the order and the subscription.
	// `userId` is the account of the server session, never a request value.
	const checkout = await createProductCheckout(
		polar,
		productId,
		{
			successUrl: env.POLAR_SUCCESS_URL,
			externalCustomerId: userId,
			metadata: { userId },
		},
		await referralDiscountFor(userId, tier, period)
	);

	return { url: checkout.url };
}

export async function createSponsorshipCheckout(
	slot: SponsorshipSlot,
	onboardToken: string,
	successUrl: string
): Promise<{ url: string }> {
	if (!isSponsorshipSlot(slot) || SPONSORSHIP_TIERS[slot].hidden) {
		throw new CheckoutNotAvailableError("This placement is not for sale.");
	}
	const productId = setting(SPONSORSHIP_PRODUCT_KEYS[slot]);
	if (!productId) {
		throw new CheckoutNotConfiguredError(
			"Checkout is not configured for this placement."
		);
	}
	const polar = getClient();

	const checkout = await createProductCheckout(polar, productId, {
		successUrl,
		metadata: { type: "sponsorship", slot, onboardToken },
	});

	return { url: checkout.url };
}

/**
 * Starts the checkout of a paid deal position (featured, hero or Deal
 * Pass). Refused while DEALS_CHECKOUT_ENABLED is not "true": the prices are
 * proposals until the owner approves them. The product, and with it the
 * price, comes from the server's settings for the slot; the caller passes
 * no price and no deal. Discount codes are not accepted and the seasonal
 * deals never apply. The key in the metadata ties the paid order to the
 * waiting row the route stored, which names the deal.
 */
export async function createDealSlotCheckout(
	slot: DealSlot,
	onboardToken: string,
	successUrl: string
): Promise<{ url: string }> {
	if (!(isDealSlot(slot) && dealsCheckoutEnabled(process.env))) {
		throw new CheckoutNotAvailableError("This position is not for sale.");
	}
	const productId = setting(DEAL_SLOT_TIERS[slot].productEnv);
	if (!productId) {
		throw new CheckoutNotConfiguredError(
			"Checkout is not configured for this position."
		);
	}
	const polar = getClient();
	const checkout = await polar.checkouts.create({
		products: [productId],
		successUrl,
		allowDiscountCodes: false,
		metadata: { type: DEAL_SLOT_EVENT_TYPE, slot, onboardToken },
	});
	return { url: checkout.url };
}
