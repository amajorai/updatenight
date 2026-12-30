import { isPlanTier, tierOfSubscription } from "@updatenight/config";
import type { Tier } from "@updatenight/types";
import { maybeSendFoundingThankYou } from "./founding-thank-you.ts";
import { setting } from "./polar-client.ts";
import {
	getExternalUserId,
	isPaidOrder,
	type WebhookData,
} from "./polar-events.ts";
import { paidTierOfProduct } from "./polar-products.ts";
import { endReplacedSubscriptions } from "./replaced-subscriptions.ts";
import {
	endSubscriptionPlan,
	rowForPaidOrder,
	runsFromAnotherPurchase,
	type StoredPlan,
	storedPlanOf,
	wasRefunded,
} from "./stored-plan.ts";

// Project Pack is no longer sold: there is no checkout for it. Orders that
// were paid before still arrive (and are redelivered) and are honoured.
export function isProjectPackOrder(data: WebhookData): boolean {
	const marked =
		data.metadata?.type === "project-pack" ||
		data.product?.metadata?.type === "project-pack";
	if (!marked) {
		return false;
	}
	// Where the pack product is configured and the order names its product,
	// the two must match: metadata on an order of another product is not a
	// pack.
	const packProduct = setting("POLAR_PRODUCT_PROJECT_PACK");
	const productId = data.product?.id ?? data.product_id;
	return !(packProduct && productId && productId !== packProduct);
}

export async function handleProjectPackPaid(
	data: WebhookData,
	timestamp: string | undefined
): Promise<void> {
	const userId = getExternalUserId(data);
	const purchaseDate = data.paid_at ?? timestamp ?? data.created_at;
	const purchaseTime = purchaseDate ? Date.parse(purchaseDate) : Number.NaN;
	if (!(userId && data.id && Number.isFinite(purchaseTime))) {
		return;
	}

	// A pack order that is delivered late or again must not take away a plan
	// the user bought since: a Lifetime plan or a running subscription. One
	// that was refunded gives nothing.
	const stored = await storedPlanOf(userId);
	if (
		runsFromAnotherPurchase(stored, data.id) ||
		wasRefunded(stored, data.id)
	) {
		return;
	}

	const { Subscription } = await import("@updatenight/db");
	const expiresAt = new Date(purchaseTime + 30 * 24 * 60 * 60 * 1000);
	await Subscription.findOneAndUpdate(
		rowForPaidOrder(userId, data.id),
		{
			userId,
			tier: "pro",
			status: "active",
			polarId: data.id,
			currentPeriodEnd: expiresAt,
			expiresAt,
		},
		{ upsert: true }
	);
}

// The plan of a subscription this site already knows, for an event whose
// product is no longer configured (a renewal after the product ids were
// replaced). The stored row must come from this same Polar subscription, so
// an unknown product can keep a plan and can never start one.
function knownTierOfSubscription(
	stored: StoredPlan | null,
	polarId: string | undefined
): Exclude<Tier, "free"> | null {
	if (!(polarId && stored?.polarId === polarId)) {
		return null;
	}
	return isPlanTier(stored.tier) && stored.tier !== "free" ? stored.tier : null;
}

export async function handleSubscriptionUpdated(
	data: WebhookData
): Promise<void> {
	const userId = getExternalUserId(data);
	if (!userId) {
		return;
	}
	const stored = await storedPlanOf(userId);
	const tier =
		paidTierOfProduct(data) ?? knownTierOfSubscription(stored, data.id);
	if (!tier) {
		return;
	}
	const status = data.status ?? "active";
	// A Lifetime plan is never replaced by a subscription, and no running plan
	// is replaced by an event that does not give a running one.
	if (
		runsFromAnotherPurchase(stored, data.id) &&
		(tierOfSubscription(stored) === "lifetime" || status !== "active")
	) {
		return;
	}

	const { Subscription } = await import("@updatenight/db");
	await Subscription.findOneAndUpdate(
		{ userId },
		{
			userId,
			tier,
			status,
			polarId: data.id,
			currentPeriodEnd: data.current_period_end
				? new Date(data.current_period_end)
				: undefined,
			expiresAt: null,
		},
		{ upsert: true }
	);

	if (tier === "lifetime") {
		await maybeSendFoundingThankYou(userId);
	}
}

export async function handleSubscriptionEnding(
	type: "subscription.canceled" | "subscription.revoked",
	data: WebhookData
): Promise<void> {
	const userId = getExternalUserId(data);
	if (userId) {
		await endSubscriptionPlan(type, {
			id: data.id,
			userId,
			status: data.status,
			currentPeriodEnd: data.current_period_end,
		});
	}
}

// Lifetime is a one-time product, so Polar reports it as an order and never
// as a subscription.
export function isLifetimeOrder(data: WebhookData): boolean {
	return paidTierOfProduct(data) === "lifetime";
}

// Grants the Lifetime plan for a paid order of the lifetime product. Applying
// the same order again writes the same row and sends no second email. An order
// that was refunded since gives nothing, although its old event says paid.
// Last, a subscription the buyer still has stops renewing at Polar.
export async function handleLifetimePaid(data: WebhookData): Promise<void> {
	const userId = getExternalUserId(data);
	if (!(userId && data.id && isPaidOrder(data))) {
		return;
	}
	if (wasRefunded(await storedPlanOf(userId), data.id)) {
		return;
	}
	const { Subscription } = await import("@updatenight/db");
	const before = (await Subscription.findOneAndUpdate(
		rowForPaidOrder(userId, data.id),
		{
			userId,
			tier: "lifetime",
			status: "active",
			polarId: data.id,
			// A plan that was bought before may have left an end date behind.
			currentPeriodEnd: null,
			expiresAt: null,
		},
		{ upsert: true }
	)) as { polarId?: string; tier?: string } | null;
	if (!(before?.tier === "lifetime" && before.polarId === data.id)) {
		await maybeSendFoundingThankYou(userId);
	}
	await endReplacedSubscriptions({ customerId: data.customer_id, userId });
}

// The plan an order gives as a one-time purchase. The orders of a subscription
// are not among them: their plan follows the subscription's own events.
export function oneTimePlanOf(data: WebhookData): "lifetime" | "pro" | null {
	if (isProjectPackOrder(data)) {
		return "pro";
	}
	return isLifetimeOrder(data) ? "lifetime" : null;
}
