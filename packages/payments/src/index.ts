import { Polar } from "@polar-sh/sdk";
import { validateEvent } from "@polar-sh/sdk/webhooks";
import {
	DEAL_SLOT_TIERS,
	type DealSlot,
	dealsCheckoutEnabled,
	isDealSlot,
	isPlanTier,
	PURCHASABLE_TIERS,
	type PurchasableTier,
	SPONSORSHIP_TIERS,
	type SponsorshipSlot,
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config";
import { polarServer } from "@updatenight/config/polar";
import { env } from "@updatenight/env/server";
import type { Tier } from "@updatenight/types";
import { applyDealSlotPaid, DEAL_SLOT_EVENT_TYPE } from "./deal-slots.ts";
import { noteReferralOrder, referralDiscountFor } from "./referral-rewards.ts";
import { seasonalDiscountIdFor } from "./seasonal-discounts.ts";
import {
	isSponsorshipSlot,
	type StoredSponsorship,
	syncSponsoredEntry,
} from "./sponsored-entries.ts";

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
export {
	expireSponsorships,
	syncSponsoredEntry,
} from "./sponsored-entries.ts";

/** A checkout that cannot be started because a setting is missing. */
export class CheckoutNotConfiguredError extends Error {}
/** A checkout for something that is not for sale. */
export class CheckoutNotAvailableError extends Error {}

export type FastTrackRefusal =
	| "not_found"
	| "already_fast_tracked"
	| "already_reviewed";
/** A fast-track checkout the caller may not start for that tool request. */
export class FastTrackRefusedError extends CheckoutNotAvailableError {
	readonly reason: FastTrackRefusal;
	constructor(reason: FastTrackRefusal) {
		super("Fast-track review cannot be bought for this request.");
		this.reason = reason;
	}
}

// A setting from the environment, or null when it is missing or blank.
function setting(key: string): string | null {
	const value = process.env[key]?.trim();
	return value ? value : null;
}

// Without an access token no request is sent to Polar at all.
function getClient(): Polar {
	const accessToken = env.POLAR_ACCESS_TOKEN?.trim();
	if (!accessToken) {
		throw new CheckoutNotConfiguredError("Payments are not configured.");
	}
	// POLAR_SANDBOX picks the server, as for the Better Auth plugin in
	// packages/auth, so both always talk to the same Polar.
	return new Polar({ accessToken, server: polarServer(env) });
}

export type BillingPeriod = "monthly" | "yearly";

// The plans that can be bought and the setting that names each Polar product.
// A plan or period that is not in this table cannot be checked out, whatever
// product ids the environment holds. Studio and Team are no longer sold.
const CHECKOUT_PRODUCT_KEYS: Record<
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
const SPONSORSHIP_PRODUCT_KEYS: Record<SponsorshipSlot, string> = {
	starter: "POLAR_PRODUCT_SPONSOR_STARTER",
	newsletter: "POLAR_PRODUCT_SPONSOR_NEWSLETTER",
	platinum: "POLAR_PRODUCT_SPONSOR_PLATINUM",
	spotlight: "POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
};

export function validatePolarWebhook(
	body: string,
	headers: Record<string, string>,
	secret: string
): void {
	validateEvent(body, headers, secret);
}

interface WebhookData {
	created_at?: string;
	current_period_end?: string;
	customer?: { email?: string; external_id?: string };
	customer_external_id?: string;
	id?: string;
	metadata?: {
		type?: string;
		slot?: string;
		onboardToken?: string;
		toolRequestId?: string;
		userId?: string;
	};
	paid_at?: string;
	product?: {
		id?: string;
		metadata?: {
			tier?: string;
			type?: string;
			slot?: string;
			onboardToken?: string;
		};
	};
	product_id?: string;
	status?: string;
	/** What the buyer paid for an order, in the smallest currency unit. */
	total_amount?: number;
}

type SponsorshipPolarField = "polarOrderId" | "polarSubscriptionId";

// The sponsorship an event is about: the one its checkout was started for
// (the onboarding token in the checkout metadata), or the one already tied
// to that Polar subscription or order.
async function findSponsorship(
	data: WebhookData,
	onboardToken: string | undefined,
	field: SponsorshipPolarField
): Promise<StoredSponsorship | null> {
	if (!(onboardToken || data.id)) {
		return null;
	}
	const { Sponsorship } = await import("@updatenight/db");
	const row = await Sponsorship.findOne(
		onboardToken ? { onboardToken } : { [field]: data.id }
	).lean<StoredSponsorship | null>();
	// Only sponsor placements. The row of a paid deal position is moved by
	// its own handler alone, which checks the paid product; here it would
	// pass without one.
	return row && isSponsorshipSlot(row.slot) ? row : null;
}

// The first time an event ties a sponsorship to a Polar subscription or
// order, the paid product must be the one this site sells for that placement.
// Later events of the same Polar object pass, so a sponsor keeps the
// placement when the product id is replaced for a new price.
function paidForTheSlot(
	row: StoredSponsorship,
	data: WebhookData,
	field: SponsorshipPolarField
): boolean {
	if (row[field] && row[field] === data.id) {
		return true;
	}
	const expected = isSponsorshipSlot(row.slot)
		? setting(SPONSORSHIP_PRODUCT_KEYS[row.slot])
		: null;
	const productId = data.product?.id ?? data.product_id;
	return !(expected && productId && productId !== expected);
}

async function endSponsorship(row: StoredSponsorship): Promise<void> {
	const { Sponsorship } = await import("@updatenight/db");
	await Sponsorship.updateOne(
		{ _id: row._id },
		{ $set: { status: "canceled" } }
	);
	await syncSponsoredEntry(row.entryId);
}

// Subscription states in which nothing is paid for any more.
const ENDED_SUBSCRIPTION_STATES = new Set([
	"canceled",
	"incomplete_expired",
	"unpaid",
]);

async function handleSponsorshipSubscription(
	data: WebhookData,
	onboardToken: string | undefined,
	buyerEmail: string | undefined
): Promise<void> {
	const row = await findSponsorship(data, onboardToken, "polarSubscriptionId");
	if (!(row && data.id)) {
		return;
	}
	// Only a subscription that Polar reports as active is paid for. One that
	// has ended ends the placement; any other state changes nothing.
	if (data.status !== "active") {
		if (
			ENDED_SUBSCRIPTION_STATES.has(data.status ?? "") &&
			row.polarSubscriptionId === data.id
		) {
			await endSponsorship(row);
		}
		return;
	}
	if (!paidForTheSlot(row, data, "polarSubscriptionId")) {
		return;
	}
	const update: Record<string, unknown> = {
		status: "active",
		polarSubscriptionId: data.id,
	};
	if (!row.startsAt) {
		update.startsAt = new Date();
	}
	if (buyerEmail) {
		update.buyerEmail = buyerEmail;
	}
	const paidUntil = Date.parse(data.current_period_end ?? "");
	if (Number.isFinite(paidUntil)) {
		update.endsAt = new Date(paidUntil);
	}
	const { Sponsorship } = await import("@updatenight/db");
	await Sponsorship.updateOne({ _id: row._id }, { $set: update });
	await syncSponsoredEntry(row.entryId);
}

async function handleSponsorshipCanceled(
	data: WebhookData,
	onboardToken: string | undefined
): Promise<void> {
	const row = await findSponsorship(data, onboardToken, "polarSubscriptionId");
	if (!row) {
		return;
	}
	// The event of another subscription never ends this placement.
	if (row.polarSubscriptionId && row.polarSubscriptionId !== data.id) {
		return;
	}
	// Canceled for the end of the paid period: the sponsor paid until then,
	// so the placement runs until then and ends by its date.
	const paidUntil = Date.parse(data.current_period_end ?? "");
	if (
		data.status === "active" &&
		row.status === "active" &&
		Number.isFinite(paidUntil) &&
		paidUntil > Date.now()
	) {
		const { Sponsorship } = await import("@updatenight/db");
		await Sponsorship.updateOne(
			{ _id: row._id },
			{ $set: { endsAt: new Date(paidUntil) } }
		);
		await syncSponsoredEntry(row.entryId);
		return;
	}
	await endSponsorship(row);
}

// One-time placements (the featured listing) start with a paid order. An
// order that is only created, pending or refunded starts nothing, and the
// same order delivered again does not start the days over.
async function handleSponsorshipOrder(
	type: string,
	data: WebhookData,
	onboardToken: string | undefined,
	slot: string | undefined,
	buyerEmail: string | undefined
): Promise<void> {
	if (!(type === "order.paid" && isPaidOrder(data) && data.id)) {
		return;
	}
	const { Sponsorship } = await import("@updatenight/db");
	let row = await findSponsorship(data, onboardToken, "polarOrderId");
	if (!row) {
		// A paid order of a placement that was not started on this site (for
		// example from the Polar storefront) gets a row an admin can complete.
		if (onboardToken || !isSponsorshipSlot(slot)) {
			return;
		}
		row = { _id: null, slot };
	}
	if (!isSponsorshipSlot(row.slot)) {
		return;
	}
	const tier = SPONSORSHIP_TIERS[row.slot];
	// Monthly placements are driven by their subscription events alone; the
	// order of each billing cycle must not rewrite their dates.
	if (tier.recurring || row.polarOrderId === data.id) {
		return;
	}
	if (!paidForTheSlot(row, data, "polarOrderId")) {
		return;
	}
	const startsAt = new Date();
	const update: Record<string, unknown> = {
		status: "active",
		polarOrderId: data.id,
		startsAt,
		endsAt: new Date(startsAt.getTime() + tier.durationDays * 86_400_000),
	};
	if (buyerEmail) {
		update.buyerEmail = buyerEmail;
	}
	if (row._id === null) {
		await Sponsorship.updateOne(
			{ polarOrderId: data.id },
			{ $setOnInsert: { ...update, slot: row.slot } },
			{ upsert: true }
		);
		return;
	}
	await Sponsorship.updateOne({ _id: row._id }, { $set: update });
	await syncSponsoredEntry(row.entryId);
}

function metadataText(value: unknown): string | undefined {
	return typeof value === "string" && value ? value : undefined;
}

async function handleSponsorshipWebhook(
	type: string,
	data: WebhookData
): Promise<void> {
	const onboardToken = metadataText(
		data.metadata?.onboardToken ?? data.product?.metadata?.onboardToken
	);
	const slot = metadataText(
		data.metadata?.slot ?? data.product?.metadata?.slot
	);
	const buyerEmail = data.customer?.email;

	if (type === "subscription.created" || type === "subscription.updated") {
		await handleSponsorshipSubscription(data, onboardToken, buyerEmail);
		return;
	}
	if (type === "subscription.canceled") {
		await handleSponsorshipCanceled(data, onboardToken);
		return;
	}
	if (type === "order.created" || type === "order.paid") {
		await handleSponsorshipOrder(type, data, onboardToken, slot, buyerEmail);
	}
}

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

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** True when the fast-track product is configured, so the fee can be sold. */
export function fastTrackConfigured(): boolean {
	return (
		setting("POLAR_PRODUCT_FAST_TRACK") !== null &&
		Boolean(env.POLAR_ACCESS_TOKEN?.trim())
	);
}

/**
 * Starts the checkout of the fast-track review fee for one tool request.
 * Only the user who submitted that request can start it, and only while the
 * request is still waiting and not fast-tracked yet. A request of somebody
 * else is answered exactly like one that does not exist. The seasonal deals
 * never apply to this fee and no discount code is accepted.
 */
export async function createFastTrackCheckout(
	userId: string,
	toolRequestId: string
): Promise<{ url: string }> {
	const productId = setting("POLAR_PRODUCT_FAST_TRACK");
	if (!productId) {
		throw new CheckoutNotConfiguredError(
			"Fast-track review is not configured."
		);
	}
	const polar = getClient();
	if (!(userId && OBJECT_ID.test(toolRequestId))) {
		throw new FastTrackRefusedError("not_found");
	}
	const { ToolRequest } = await import("@updatenight/db");
	const request = await ToolRequest.findById(toolRequestId).lean<{
		priority?: boolean;
		status?: string;
		userId?: string;
	} | null>();
	if (!request?.userId || String(request.userId) !== userId) {
		throw new FastTrackRefusedError("not_found");
	}
	if (request.priority === true) {
		throw new FastTrackRefusedError("already_fast_tracked");
	}
	if (request.status !== "pending") {
		throw new FastTrackRefusedError("already_reviewed");
	}

	const checkout = await polar.checkouts.create({
		products: [productId],
		successUrl: env.POLAR_SUCCESS_URL,
		externalCustomerId: userId,
		allowDiscountCodes: false,
		metadata: { type: "fast-track", toolRequestId, userId },
	});
	return { url: checkout.url };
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

async function maybeSendFoundingThankYou(userId: string): Promise<void> {
	try {
		const { client } = await import("@updatenight/db");
		const userDoc = await client
			.db()
			.collection("user")
			.findOne({ id: userId });
		if (userDoc?.email) {
			// biome-ignore lint/suspicious/noExplicitAny: dynamic import of email package
			const emailPkg = await import("@updatenight/email" as any);
			await emailPkg.sendFoundingThankYou({
				email: userDoc.email as string,
				name: userDoc.name as string | undefined,
			});
		}
	} catch {
		// failing email must not break webhook response
	}
}

// The account an event is about. The customer's external id names it first.
// The checkout metadata names the account that paid; this server writes it
// from the session, never from a request. It serves when the order hangs on a
// customer without an external id. When both name an account and differ, the
// external id wins: metadata never moves a plan away from a linked customer.
function getExternalUserId(data: WebhookData): string | undefined {
	const externalId =
		metadataText(data.customer?.external_id) ??
		metadataText(data.customer_external_id);
	const paidBy = metadataText(data.metadata?.userId);
	if (externalId && paidBy && externalId !== paidBy) {
		console.warn(
			`[payments] Polar object ${data.id ?? "(no id)"} names one account in the customer's external id and another in the checkout metadata. The external id is used.`
		);
	}
	return externalId ?? paidBy;
}

function isSponsorshipEvent(data: WebhookData): boolean {
	return (
		data.product?.metadata?.type === "sponsorship" ||
		data.metadata?.type === "sponsorship" ||
		Boolean(data.metadata?.onboardToken) ||
		Boolean(data.product?.metadata?.onboardToken)
	);
}

// Project Pack is no longer sold: there is no checkout for it. Orders that
// were paid before still arrive (and are redelivered) and are honoured.
function isProjectPackOrder(data: WebhookData): boolean {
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

async function handleProjectPackPaid(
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
	// the user bought since: a Lifetime plan or a running subscription.
	if (runsFromAnotherPurchase(await storedPlanOf(userId), data.id)) {
		return;
	}

	const { Subscription } = await import("@updatenight/db");
	const expiresAt = new Date(purchaseTime + 30 * 24 * 60 * 60 * 1000);
	await Subscription.findOneAndUpdate(
		{ userId },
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

function isDealSlotOrder(data: WebhookData): boolean {
	return data.metadata?.type === DEAL_SLOT_EVENT_TYPE;
}

function isFastTrackOrder(data: WebhookData): boolean {
	return data.metadata?.type === "fast-track";
}

// Marks a tool request as fast-tracked after its fee is paid. Everything must
// hold: the order says it is paid, it is an order of exactly the configured
// fast-track product, and it names a request of the buyer. The write changes
// a request once; the same event delivered again changes nothing.
async function handleFastTrackPaid(
	data: WebhookData,
	timestamp: string | undefined
): Promise<void> {
	const fastTrackProduct = setting("POLAR_PRODUCT_FAST_TRACK");
	const productId = data.product?.id ?? data.product_id;
	const toolRequestId = data.metadata?.toolRequestId;
	const userId = getExternalUserId(data);
	if (
		!(
			isPaidOrder(data) &&
			fastTrackProduct &&
			productId === fastTrackProduct &&
			userId &&
			data.id &&
			typeof toolRequestId === "string" &&
			OBJECT_ID.test(toolRequestId)
		)
	) {
		return;
	}
	const paidTime = Date.parse(data.paid_at ?? timestamp ?? "");
	const { ToolRequest } = await import("@updatenight/db");
	await ToolRequest.updateOne(
		{ _id: toolRequestId, userId, priority: { $ne: true } },
		{
			$set: {
				priority: true,
				priorityPaidAt: new Date(
					Number.isFinite(paidTime) ? paidTime : Date.now()
				),
				priorityOrderId: data.id,
			},
		}
	);
}

// The paid plan a Polar product stands for, or null when the product is not
// one of this site's plans. A configured product id decides first, then the
// `tier` in the product's metadata when it names a known paid plan. There is
// no default: an event for anything else gives no plan.
function paidTierOfProduct(data: WebhookData): Exclude<Tier, "free"> | null {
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

type StoredPlan = SubscriptionAccess & { polarId?: string };

// The subscription row of a user as it is stored now.
async function storedPlanOf(userId: string): Promise<StoredPlan | null> {
	const { Subscription } = await import("@updatenight/db");
	return Subscription.findOne({ userId }).lean<StoredPlan | null>();
}

// True when the user holds a running plan that did not come from the Polar
// object `polarId`. An event of another, older purchase of the same user
// must not cancel or downgrade what a later purchase gave: a Lifetime plan, a
// Project Pack or a newer subscription.
function runsFromAnotherPurchase(
	stored: StoredPlan | null,
	polarId: string | undefined
): boolean {
	return tierOfSubscription(stored) !== "free" && stored?.polarId !== polarId;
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

async function handleSubscriptionUpdated(data: WebhookData): Promise<void> {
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

async function handleSubscriptionCanceled(data: WebhookData): Promise<void> {
	const userId = getExternalUserId(data);
	if (!userId) {
		return;
	}
	if (runsFromAnotherPurchase(await storedPlanOf(userId), data.id)) {
		return;
	}
	const { Subscription } = await import("@updatenight/db");
	await Subscription.findOneAndUpdate({ userId }, { status: "canceled" });
}

// Lifetime is a one-time product, so Polar reports it as an order and never
// as a subscription.
function isLifetimeOrder(data: WebhookData): boolean {
	return paidTierOfProduct(data) === "lifetime";
}

// The order itself must say it is paid, whatever the event is called. A
// pending, refunded or partially refunded order gives nothing.
function isPaidOrder(data: WebhookData): boolean {
	return data.status === "paid";
}

// Grants the Lifetime plan for a paid order of the lifetime product. Applying
// the same order again writes the same row and sends no second email.
async function handleLifetimePaid(data: WebhookData): Promise<void> {
	const userId = getExternalUserId(data);
	if (!(userId && data.id && isPaidOrder(data))) {
		return;
	}
	const { Subscription } = await import("@updatenight/db");
	const before = (await Subscription.findOneAndUpdate(
		{ userId },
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
}

interface VerifiedPolarEvent {
	data: WebhookData;
	timestamp?: string;
	type: string;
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

	if (isDealSlotOrder(data)) {
		// Nothing else may read an order that is marked as a deal slot. The
		// deal, the slot and the campaign come from the stored row its key
		// names, never from the event.
		if (type === "order.paid") {
			await applyDealSlotPaid({
				id: data.id,
				status: data.status,
				productId: data.product?.id ?? data.product_id,
				onboardToken: metadataText(data.metadata?.onboardToken),
				buyerEmail: data.customer?.email,
			});
		}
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
	if (type === "subscription.canceled") {
		await handleSubscriptionCanceled(data);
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
