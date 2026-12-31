import {
	validateEvent,
	WebhookVerificationError,
} from "@polar-sh/sdk/webhooks";
import { handleFastTrackPaid, isFastTrackOrder } from "./fast-track.ts";
import { applyKeyedOrder } from "./keyed-orders.ts";
import {
	handleLifetimePaid,
	handleProjectPackPaid,
	handleSubscriptionEnding,
	handleSubscriptionUpdated,
	isLifetimeOrder,
	isProjectPackOrder,
	oneTimePlanOf,
} from "./plan-events.ts";
import { getClient } from "./polar-client.ts";
import {
	getExternalUserId,
	isPaidOrder,
	metadataText,
	type VerifiedPolarEvent,
	type WebhookData,
} from "./polar-events.ts";
import { paidTierOfProduct } from "./polar-products.ts";
import { noteReferralOrder } from "./referral-rewards.ts";
import {
	handleSponsorshipWebhook,
	isSponsorshipEvent,
} from "./sponsorship-events.ts";
import { endRefundedPlan } from "./stored-plan.ts";

export {
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	type FastTrackRefusal,
	FastTrackRefusedError,
} from "./checkout-errors.ts";
export {
	createCheckout,
	createDealSlotCheckout,
	createSponsorshipCheckout,
} from "./checkouts.ts";
export { createFastTrackCheckout, fastTrackConfigured } from "./fast-track.ts";
export type { BillingPeriod } from "./polar-products.ts";
export {
	type GrantResult,
	grantReferralReward,
	referralDiscountReady,
	referralRewardsOn,
	type SettleResult,
	settleDueReferrals,
} from "./referral-rewards.ts";
export {
	activeSeasonalDeal,
	type SeasonalDeal,
	seasonalDealsForYear,
} from "./seasonal-deals.ts";
export { getSeasonalOffer, type SeasonalOffer } from "./seasonal-discounts.ts";
export { expireSponsorships, syncSponsoredEntry } from "./sponsored-entries.ts";

/**
 * Throws when Polar did not sign the body. A signed event that the SDK cannot
 * read passes: `handleWebhook` checks it again and fails before it writes, so
 * the caller can log it as a failed event and not as a wrong signature.
 */
export function validatePolarWebhook(
	body: string,
	headers: Record<string, string>,
	secret: string
): void {
	try {
		validateEvent(body, headers, secret);
	} catch (error) {
		if (error instanceof WebhookVerificationError) {
			throw error;
		}
	}
}

export async function getSubscription(userId: string) {
	const { Subscription } = await import("@updatenight/db");
	return Subscription.findOne({ userId }).lean();
}

export async function cancelSubscription(userId: string): Promise<void> {
	const polar = getClient();
	const { Subscription } = await import("@updatenight/db");
	const sub = await Subscription.findOne({ userId, status: "active" });
	if (!sub?.polarId) {
		return;
	}

	await polar.subscriptions.revoke({ id: sub.polarId });
	sub.status = "canceled";
	await sub.save();
}

// Referral bookkeeping for a paid or refunded plan order. It runs after
// billing and can never fail it: an error here is logged and the event still
// counts as handled, so a fault in the referral code cannot stop plan
// updates. The buyer is the customer the provider names, not checkout
// metadata.
async function noteReferralEvent(event: VerifiedPolarEvent): Promise<void> {
	const { type, data } = event;
	if (type !== "order.paid" && type !== "order.refunded") {
		return;
	}
	if (isSponsorshipEvent(data) || isFastTrackOrder(data)) {
		return;
	}
	const isPlanOrder = paidTierOfProduct(data) !== null;
	if (type === "order.paid" && !(isPaidOrder(data) && isPlanOrder)) {
		return;
	}
	try {
		await noteReferralOrder({
			type,
			orderId: data.id,
			userId: data.customer?.external_id ?? data.customer_external_id,
			amount: data.total_amount,
			paidAt: data.paid_at,
			timestamp: event.timestamp,
		});
	} catch (error) {
		console.error(
			"[payments] referral step failed:",
			error instanceof Error ? error.message : "unknown error"
		);
	}
}

/**
 * Applies a Polar event to billing state. Callers must have verified the
 * provider signature first; `handleWebhook` is the only request entry point.
 */
export async function applyVerifiedPolarEvent(
	event: VerifiedPolarEvent
): Promise<void> {
	await applyBillingEvent(event);
	await noteReferralEvent(event);
}

async function applyBillingEvent(event: VerifiedPolarEvent): Promise<void> {
	const { type, data } = event;

	// Nothing else may read an order that is marked as a deal slot or a launch
	// day. What it gives comes from the stored row its key names, never from
	// the event.
	const keyed = await applyKeyedOrder(type, data.metadata?.type, {
		id: data.id,
		status: data.status,
		productId: data.product?.id ?? data.product_id,
		onboardToken: metadataText(data.metadata?.onboardToken),
		buyerEmail: data.customer?.email,
	});
	if (keyed) {
		return;
	}
	if (isSponsorshipEvent(data)) {
		await handleSponsorshipWebhook(type, data);
		return;
	}
	if (isFastTrackOrder(data)) {
		// Nothing else may read an order that is marked as a fast-track fee.
		if (type === "order.paid") {
			await handleFastTrackPaid(data, event.timestamp);
		}
		return;
	}
	if (type === "order.refunded") {
		await endRefundedPlan({
			id: data.id,
			userId: getExternalUserId(data),
			status: data.status,
			plan: oneTimePlanOf(data),
		});
		return;
	}
	if (type === "order.paid" && isProjectPackOrder(data)) {
		await handleProjectPackPaid(data, event.timestamp);
		return;
	}
	if (type === "order.paid" && isLifetimeOrder(data)) {
		await handleLifetimePaid(data);
		return;
	}
	if (type === "subscription.created" || type === "subscription.updated") {
		await handleSubscriptionUpdated(data);
		return;
	}
	if (type === "subscription.canceled" || type === "subscription.revoked") {
		await handleSubscriptionEnding(type, data);
	}
}

function readSignedPaidAt(raw: string): string | undefined {
	const parsed = JSON.parse(raw) as { data?: { paid_at?: unknown } };
	const paidAt = parsed.data?.paid_at;
	return typeof paidAt === "string" ? paidAt : undefined;
}

export async function handleWebhook(req: Request): Promise<void> {
	const secret = process.env.POLAR_WEBHOOK_SECRET;
	if (!secret) {
		throw new Error("Polar webhook secret is not configured");
	}
	const raw = await req.text();
	// Throws before any billing or database access when the raw body is
	// unsigned, tampered, stale, or not a known Polar event.
	const event = validateEvent(
		raw,
		Object.fromEntries(req.headers.entries()),
		secret
	);
	const incoming = event.data as WebhookData & {
		createdAt?: Date | null;
		currentPeriodEnd?: Date | null;
		customer?: { email?: string; externalId?: string | null };
		customerId?: string | null;
		productId?: string | null;
		totalAmount?: number | null;
	};
	const externalId = incoming.customer?.externalId ?? undefined;
	const data: WebhookData = {
		...incoming,
		customer: incoming.customer
			? { email: incoming.customer.email, external_id: externalId }
			: undefined,
		customer_external_id: externalId,
		customer_id: incoming.customerId ?? undefined,
		product_id: incoming.productId ?? undefined,
		current_period_end: incoming.currentPeriodEnd?.toISOString(),
		created_at: incoming.createdAt?.toISOString(),
		paid_at: readSignedPaidAt(raw),
		total_amount: incoming.totalAmount ?? undefined,
	};
	await applyVerifiedPolarEvent({
		type: event.type,
		timestamp: event.timestamp?.toISOString(),
		data,
	});
}
