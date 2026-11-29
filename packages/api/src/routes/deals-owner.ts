/**
 * What a merchant does without an account: submit a deal through the
 * signed form link, unsubscribe from invites, and (when the checkout is
 * switched on) buy a featured position. Plus the webhook of the email
 * provider for bounces and complaints.
 *
 * The signed token is the only key. It is checked again on every request
 * (signature, purpose, expiry, then the stored contact and campaign), and
 * the merchant, the campaign, the deal's status and its position always
 * come from the server. No handler here logs a token, a secret or a body.
 *
 * The form token travels in the request body, never in an API address, so
 * it does not end up in the access log of a proxy. The unsubscribe token
 * must be in the address: mail programs post to the List-Unsubscribe link
 * as it is (RFC 8058). It can do one thing only, which is to unsubscribe.
 */
import { randomUUID } from "node:crypto";
import {
	DEAL_CHECKOUT_DOMAINS,
	DEAL_FORM_LIMITS,
	DEAL_SLOT_TIERS,
	DEAL_SLOTS,
	type DealSlot,
	dealsCheckoutEnabled,
	fullHeroCountry,
} from "@updatenight/config";
import {
	type DealTokenClaims,
	type DealTokenFailure,
	readDealTokenKeys,
	verifyDealToken,
} from "@updatenight/db/deal-tokens";
import type { DealKind } from "@updatenight/types/deals";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import {
	buildOwnerDeal,
	campaignTakesDeals,
	DealFormError,
	dealFormInput,
	type FormCampaign,
	type FormMerchant,
	formIssues,
	maskEmail,
	siteHost,
} from "../lib/deal-form.ts";
import {
	deliveryOf,
	EMAIL_WEBHOOK_SECRET_ENV,
	emailEventOf,
	isSignedDelivery,
} from "../lib/email-webhook.ts";
import {
	admitDealSubmit,
	admitSponsorCheckout,
	entryIdSchema,
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";

const dealsOwner = new Hono<AppEnv>();

type Ctx = Context<AppEnv>;
type Row = Record<string, unknown> & { _id: unknown };

const NO_STORE = "no-store";
const NO_REFERRER = "no-referrer";
/** A started hero checkout holds its slot this long while the buyer pays. */
const HERO_HOLD_MS = 30 * 60 * 1000;
const MAX_TOKEN_FIELD = 200;

interface StoredContact {
	_id: unknown;
	consentAt?: Date | null;
	dealPassUntil?: Date | null;
	email?: string;
	merchantName?: string;
	merchantUrl: string;
	optedOut?: boolean;
}

interface FormAccess {
	campaign: FormCampaign;
	claims: DealTokenClaims;
	contact: StoredContact;
	merchant: FormMerchant;
}

interface Refusal {
	error: string;
	reason: "expired" | "invalid" | "unavailable";
	status: 401 | 410 | 503;
}

const INVALID_LINK: Refusal = {
	status: 401,
	reason: "invalid",
	error: "This link is not valid. Use the link from your invite email.",
};
const EXPIRED_LINK: Refusal = {
	status: 410,
	reason: "expired",
	error: "This link has expired: the campaign is over.",
};
const UNAVAILABLE: Refusal = {
	status: 503,
	reason: "unavailable",
	error: "The deal form is not available right now.",
};

// A forged, damaged and wrong-purpose token all get the same answer, so the
// answer says nothing about why a token failed.
function refusalOf(reason: DealTokenFailure): Refusal {
	if (reason === "not_configured") {
		return UNAVAILABLE;
	}
	return reason === "expired" ? EXPIRED_LINK : INVALID_LINK;
}

function refuse(c: Ctx, refusal: Refusal) {
	c.header("Cache-Control", NO_STORE);
	return c.json(
		{ error: refusal.error, reason: refusal.reason },
		refusal.status
	);
}

function asCampaign(row: Row): FormCampaign {
	return {
		_id: String(row._id),
		slug: String(row.slug),
		name: String(row.name),
		startsAt: row.startsAt as Date,
		endsAt: row.endsAt as Date,
		countries: (row.countries as string[] | undefined) ?? [],
		kinds: (row.kinds as DealKind[] | undefined) ?? [],
		status: String(row.status),
	};
}

/**
 * Checks a form token and loads what it names. Runs on every request of
 * the form: the signature, purpose and expiry first, then the contact and
 * the campaign as they are stored now, so a link stops working when its
 * contact is deleted or its campaign closes early.
 */
async function formAccess(
	token: unknown,
	now: Date
): Promise<FormAccess | Refusal> {
	const verdict = verifyDealToken(readDealTokenKeys(), token, "deal-form", now);
	if (!verdict.ok) {
		return refusalOf(verdict.reason);
	}
	const { claims } = verdict;
	if (!claims.campaignId) {
		return INVALID_LINK;
	}
	const { Campaign, MerchantContact } = await import("@updatenight/db");
	const [contact, campaignRow] = (await Promise.all([
		MerchantContact.findById(claims.contactId)
			.select("merchantUrl merchantName email optedOut consentAt dealPassUntil")
			.lean(),
		Campaign.findById(claims.campaignId)
			.select("slug name startsAt endsAt countries kinds status")
			.lean(),
	])) as unknown as [StoredContact | null, Row | null];
	if (!(contact?.merchantUrl && campaignRow)) {
		return INVALID_LINK;
	}
	const campaign = asCampaign(campaignRow);
	if (!campaignTakesDeals(campaign, now)) {
		return EXPIRED_LINK;
	}
	return {
		claims,
		contact,
		campaign,
		merchant: {
			name:
				contact.merchantName?.trim() ||
				siteHost(contact.merchantUrl) ||
				"Merchant",
			url: contact.merchantUrl,
		},
	};
}

function isRefusal(value: FormAccess | Refusal): value is Refusal {
	return "status" in value;
}

async function jsonBody(c: Ctx): Promise<Record<string, unknown> | null> {
	const body = (await c.req.json().catch(() => null)) as unknown;
	return body && typeof body === "object" && !Array.isArray(body)
		? (body as Record<string, unknown>)
		: null;
}

/** The deals this merchant already submitted for the campaign. */
async function submittedCount(access: FormAccess): Promise<number> {
	const { Deal } = await import("@updatenight/db");
	return Deal.countDocuments({
		campaignId: access.campaign._id,
		merchantUrl: access.contact.merchantUrl,
		source: "owner",
	});
}

function slotsForSale() {
	if (!dealsCheckoutEnabled(process.env)) {
		return [];
	}
	return DEAL_SLOTS.map((slot) => {
		const tier = DEAL_SLOT_TIERS[slot];
		return {
			slot,
			name: tier.name,
			priceUsd: tier.priceUsd,
			per: tier.per,
		};
	});
}

// What the form shows before anything is typed: the merchant and the
// campaign of the link, and the limits the server will apply. A POST, so
// the token is in the body and not in the address.
dealsOwner.post("/submit/context", async (c) => {
	const body = await jsonBody(c);
	const access = await formAccess(body?.token, new Date());
	if (isRefusal(access)) {
		return refuse(c, access);
	}
	const { campaign, merchant } = access;
	const submitted = await submittedCount(access);
	c.header("Cache-Control", NO_STORE);
	c.header("Referrer-Policy", NO_REFERRER);
	return c.json({
		merchant: {
			name: merchant.name,
			url: merchant.url,
			host: siteHost(merchant.url),
		},
		campaign: {
			slug: campaign.slug,
			name: campaign.name,
			startsAt: campaign.startsAt,
			endsAt: campaign.endsAt,
			countries: campaign.countries,
			kinds: campaign.kinds,
		},
		limits: DEAL_FORM_LIMITS,
		checkoutDomains: DEAL_CHECKOUT_DOMAINS,
		submitted,
		remaining: Math.max(
			0,
			DEAL_FORM_LIMITS.dealsPerMerchantPerCampaign - submitted
		),
		slots: slotsForSale(),
	});
});

/**
 * Records the merchant's opt-in to campaign mail. Ticking "invite me to
 * future sales" is recorded as such; a submit without the tick is recorded
 * as "deal_submitted" (deals plan, email rules), and the form says so above
 * its button. An opt-out is never undone here: optedOut is not touched, and
 * the send boundary refuses an opted-out contact whatever its consent.
 */
async function recordConsent(
	access: FormAccess,
	inviteMe: boolean,
	now: Date
): Promise<void> {
	const { MerchantContact } = await import("@updatenight/db");
	if (inviteMe) {
		await MerchantContact.updateOne(
			{ _id: access.contact._id, consentSource: { $ne: "invite_checkbox" } },
			{ $set: { consentAt: now, consentSource: "invite_checkbox" } }
		);
		return;
	}
	await MerchantContact.updateOne(
		{ _id: access.contact._id, consentAt: { $exists: false } },
		{ $set: { consentAt: now, consentSource: "deal_submitted" } }
	);
}

/** A merchant with a running Deal Pass gets the pass position at once. */
async function applyRunningPass(
	access: FormAccess,
	dealId: string,
	now: Date
): Promise<void> {
	const until = access.contact.dealPassUntil;
	if (!(until instanceof Date && until.getTime() > now.getTime())) {
		return;
	}
	const { Deal } = await import("@updatenight/db");
	await Deal.updateOne(
		{ _id: dealId, featured: "none" },
		{ $set: { featured: "pass" } }
	);
}

async function admitSubmit(c: Ctx, access: FormAccess): Promise<boolean> {
	try {
		await admitDealSubmit(
			`${access.claims.contactId}:${access.claims.campaignId}`,
			publicWriteIdentity(c.req.raw.headers, null)
		);
		return true;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return false;
		}
		throw error;
	}
}

// Stores the merchant's deal as a draft with source "owner". An admin
// publishes it after a quick check.
dealsOwner.post("/submit", async (c) => {
	const now = new Date();
	const body = await jsonBody(c);
	const access = await formAccess(body?.token, now);
	if (isRefusal(access)) {
		return refuse(c, access);
	}
	c.header("Cache-Control", NO_STORE);
	const parsed = dealFormInput.safeParse(body);
	if (!parsed.success) {
		return c.json(
			{ error: "Check the marked fields.", fields: formIssues(parsed.error) },
			400
		);
	}
	let input: ReturnType<typeof buildOwnerDeal>;
	try {
		input = buildOwnerDeal(parsed.data, access.campaign, access.merchant);
	} catch (error) {
		if (error instanceof DealFormError) {
			return c.json(
				{
					error: "Check the marked fields.",
					fields: { [error.field]: error.message },
				},
				400
			);
		}
		throw error;
	}
	if (!(await admitSubmit(c, access))) {
		return c.json({ error: "Too many submits. Try again in an hour." }, 429);
	}
	if (
		(await submittedCount(access)) >=
		DEAL_FORM_LIMITS.dealsPerMerchantPerCampaign
	) {
		return c.json(
			{
				error: `You already listed ${DEAL_FORM_LIMITS.dealsPerMerchantPerCampaign} deals for this campaign.`,
				reason: "limit",
			},
			409
		);
	}
	const { createDeal, DealInputError } = await import("@updatenight/db");
	let result: Awaited<ReturnType<typeof createDeal>>;
	try {
		// createDeal forces a draft without a paid position for source "owner".
		result = await createDeal(input, { source: "owner", now });
	} catch (error) {
		if (error instanceof DealInputError) {
			return c.json(
				{
					error: "Check the marked fields.",
					fields: { [error.field]: error.message },
				},
				400
			);
		}
		throw error;
	}
	if (!result.created) {
		return c.json(
			{
				error: "This deal link is already listed for the campaign.",
				reason: "duplicate",
			},
			409
		);
	}
	await recordConsent(access, parsed.data.inviteMe === true, now);
	await applyRunningPass(access, result.id, now);
	return c.json({ ok: true, deal: { id: result.id, status: "draft" } }, 201);
});

// ---------------------------------------------------------------------------
// Unsubscribe
// ---------------------------------------------------------------------------

const INVALID_UNSUBSCRIBE = {
	error: "This unsubscribe link is not valid.",
	reason: "invalid",
} as const;

/** The token of an unsubscribe request: from the address, else the body. */
async function unsubscribeToken(c: Ctx): Promise<unknown> {
	const fromQuery = c.req.query("token");
	if (fromQuery) {
		return fromQuery;
	}
	if (c.req.method !== "POST") {
		return;
	}
	const type = c.req.header("content-type") ?? "";
	if (type.includes("application/json")) {
		return (await jsonBody(c))?.token;
	}
	if (
		type.includes("application/x-www-form-urlencoded") ||
		type.includes("multipart/form-data")
	) {
		const form = await c.req.parseBody().catch(() => null);
		return form?.token;
	}
	return;
}

function unsubscribeClaims(c: Ctx, token: unknown) {
	const verdict = verifyDealToken(
		readDealTokenKeys(),
		token,
		"unsubscribe",
		new Date()
	);
	c.header("Cache-Control", NO_STORE);
	c.header("Referrer-Policy", NO_REFERRER);
	if (verdict.ok) {
		return verdict.claims;
	}
	return verdict.reason === "not_configured"
		? c.json(
				{
					error: "Unsubscribing is not available right now.",
					reason: "unavailable",
				},
				503
			)
		: c.json(INVALID_UNSUBSCRIBE, 400);
}

// The confirm page reads this. A GET changes nothing: mail scanners open
// links, and only the POST below unsubscribes.
dealsOwner.get("/unsubscribe", async (c) => {
	const claims = unsubscribeClaims(c, await unsubscribeToken(c));
	if (claims instanceof Response) {
		return claims;
	}
	const { MerchantContact } = await import("@updatenight/db");
	const contact = (await MerchantContact.findById(claims.contactId)
		.select("merchantUrl merchantName email optedOut")
		.lean()) as StoredContact | null;
	if (!contact) {
		// Nothing is stored for this link any more, so nothing will be sent.
		return c.json({ optedOut: true, merchant: null, email: null });
	}
	return c.json({
		optedOut: contact.optedOut === true,
		merchant:
			contact.merchantName?.trim() || siteHost(contact.merchantUrl) || null,
		email: contact.email ? maskEmail(contact.email) : null,
	});
});

// Unsubscribes at once and for good. Takes the one-click POST of mail
// programs (List-Unsubscribe-Post, token in the address) and the button of
// the confirm page (token in the body). No rate limit: an unsubscribe must
// never be turned away, and each one is a single small write.
dealsOwner.post("/unsubscribe", async (c) => {
	const claims = unsubscribeClaims(c, await unsubscribeToken(c));
	if (claims instanceof Response) {
		return claims;
	}
	const { MerchantContact } = await import("@updatenight/db");
	// Only ever sets the flag; the time is that of the first unsubscribe.
	await MerchantContact.updateOne(
		{ _id: claims.contactId, optedOut: { $ne: true } },
		{ $set: { optedOut: true, optedOutAt: new Date() } }
	);
	return c.json({ ok: true, optedOut: true });
});

// ---------------------------------------------------------------------------
// Email provider webhook: bounces and complaints
// ---------------------------------------------------------------------------

/** Statuses of an email that was handed to a provider. */
const DELIVERED_STATUSES = ["queued", "sent", "bounced", "complained"];

dealsOwner.post("/email-events", async (c) => {
	const body = await c.req.text();
	const now = new Date();
	const signed = isSignedDelivery(
		deliveryOf(
			c.req.raw.headers,
			body,
			process.env[EMAIL_WEBHOOK_SECRET_ENV],
			now
		)
	);
	if (!signed) {
		// Fail closed, and the same answer for every reason.
		return c.json({ error: "Invalid signature" }, 400);
	}
	const event = emailEventOf(body);
	if (!event) {
		return c.json({ ok: true, applied: false });
	}
	const { MerchantContact, OutboundEmail } = await import("@updatenight/db");
	// Only an email this site handed to the provider: a dry-run or failed
	// row never becomes a bounce.
	const email = (await OutboundEmail.findOne({
		providerId: event.providerId,
		status: { $in: DELIVERED_STATUSES },
	})
		.select("merchantContactId status")
		.lean()) as { _id: unknown; merchantContactId: unknown } | null;
	if (!email) {
		return c.json({ ok: true, applied: false });
	}
	if (event.kind === "bounced") {
		// A complaint that came first stays a complaint.
		await OutboundEmail.updateOne(
			{ _id: email._id, status: { $ne: "complained" } },
			{ $set: { status: "bounced" } }
		);
		await MerchantContact.updateOne(
			{ _id: email.merchantContactId, bounced: { $ne: true } },
			{ $set: { bounced: true, bouncedAt: now } }
		);
		return c.json({ ok: true, applied: true });
	}
	await OutboundEmail.updateOne(
		{ _id: email._id },
		{ $set: { status: "complained" } }
	);
	await MerchantContact.updateOne(
		{ _id: email.merchantContactId },
		{ $set: { complained: true } }
	);
	// A complaint is the strongest unsubscribe there is.
	await MerchantContact.updateOne(
		{ _id: email.merchantContactId, optedOut: { $ne: true } },
		{ $set: { optedOut: true, optedOutAt: now } }
	);
	return c.json({ ok: true, applied: true });
});

// ---------------------------------------------------------------------------
// Featured checkout (off by default)
// ---------------------------------------------------------------------------

const dealSlotCheckoutInput = z.object({
	slot: z.enum(DEAL_SLOTS),
	token: z.string().min(1).max(MAX_TOKEN_FIELD),
	dealId: entryIdSchema.optional(),
});

interface StoredDeal {
	_id: unknown;
	countries?: string[];
	featured?: string;
	rejectedAt?: Date | null;
	status?: string;
}

/** The merchant's own deal in the campaign of the link, or null. */
async function ownDeal(
	access: FormAccess,
	dealId: string
): Promise<StoredDeal | null> {
	const { Deal } = await import("@updatenight/db");
	// The id from the request only selects among the deals of this
	// merchant in this campaign; any other deal is "not found".
	return (await Deal.findOne({
		_id: dealId.toLowerCase(),
		campaignId: access.campaign._id,
		merchantUrl: access.contact.merchantUrl,
	})
		.select("countries featured status rejectedAt")
		.lean()) as StoredDeal | null;
}

/** The country without a free hero slot for this deal, or null. */
async function heroFullIn(
	access: FormAccess,
	deal: StoredDeal,
	now: Date
): Promise<string | null> {
	const { Sponsorship } = await import("@updatenight/db");
	// Paid heroes, and checkouts started in the last half hour.
	const taken = (await Sponsorship.find({
		slot: "deal-hero",
		campaignId: access.campaign._id,
		dealNote: { $exists: false },
		$or: [
			{ status: "active" },
			{
				status: "pending",
				createdAt: { $gt: new Date(now.getTime() - HERO_HOLD_MS) },
			},
		],
	})
		.select("countries")
		.lean()) as { countries?: string[] }[];
	return fullHeroCountry(
		taken.map((row) => row.countries ?? []),
		deal.countries ?? [],
		DEAL_SLOT_TIERS["deal-hero"].maxPerCountry
	);
}

type SlotCheck =
	| { deal: StoredDeal | null }
	| { error: string; reason: string; status: 400 | 404 | 409 };

async function checkSlot(
	access: FormAccess,
	slot: DealSlot,
	dealId: string | undefined,
	now: Date
): Promise<SlotCheck> {
	if (slot === "deal-pass") {
		const until = access.contact.dealPassUntil;
		if (until instanceof Date && until.getTime() > now.getTime()) {
			return {
				status: 409,
				reason: "owned",
				error: "You already have a Deal Pass.",
			};
		}
		return { deal: null };
	}
	if (!dealId) {
		return {
			status: 400,
			reason: "deal",
			error: "Choose the deal this position is for.",
		};
	}
	const deal = await ownDeal(access, dealId);
	if (!deal) {
		return { status: 404, reason: "deal", error: "Deal not found." };
	}
	if (deal.status === "expired" || deal.rejectedAt) {
		return {
			status: 409,
			reason: "deal",
			error: "This deal is no longer listed.",
		};
	}
	const taken =
		slot === "deal-hero" ? deal.featured === "hero" : deal.featured !== "none";
	if (taken) {
		return {
			status: 409,
			reason: "owned",
			error: "This deal already has this position or a higher one.",
		};
	}
	if (slot === "deal-hero") {
		const full = await heroFullIn(access, deal, now);
		if (full) {
			return {
				status: 409,
				reason: "full",
				error: `All hero spots for ${full} are taken.`,
			};
		}
	}
	return { deal };
}

/**
 * Starts the checkout of a deal slot. Called by the sponsorship checkout
 * route for the deal slots. Off unless DEALS_CHECKOUT_ENABLED is "true".
 * The buyer is the merchant of a signed form link; the price is the one of
 * the Polar product the server picks for the slot; the deal must be the
 * merchant's own. Nothing about the price is read from the request.
 */
export async function dealSlotCheckout(c: Ctx, raw: unknown) {
	c.header("Cache-Control", NO_STORE);
	if (!dealsCheckoutEnabled(process.env)) {
		return c.json(
			{ error: "Featured spots are not for sale yet.", reason: "disabled" },
			503
		);
	}
	const input = dealSlotCheckoutInput.safeParse(raw);
	if (!input.success) {
		return c.json({ error: "Invalid request" }, 400);
	}
	const now = new Date();
	const access = await formAccess(input.data.token, now);
	if (isRefusal(access)) {
		return refuse(c, access);
	}
	const { slot } = input.data;
	const check = await checkSlot(access, slot, input.data.dealId, now);
	if ("error" in check) {
		return c.json({ error: check.error, reason: check.reason }, check.status);
	}
	try {
		await admitSponsorCheckout(publicWriteIdentity(c.req.raw.headers, null));
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: error.message }, 429);
		}
		throw error;
	}

	const { Sponsorship } = await import("@updatenight/db");
	// A random key that ties the payment event to this row. It is never
	// given to the buyer and opens nothing.
	const onboardToken = randomUUID();
	await Sponsorship.create({
		slot,
		status: "pending",
		onboardToken,
		campaignId: access.campaign._id,
		merchantContactId: access.claims.contactId,
		merchantUrl: access.contact.merchantUrl,
		...(check.deal
			? { dealId: check.deal._id, countries: check.deal.countries ?? [] }
			: {}),
	});

	const successUrl = `${process.env.CORS_ORIGIN ?? ""}/deals/submit?paid=1`;
	const {
		CheckoutNotAvailableError,
		CheckoutNotConfiguredError,
		createDealSlotCheckout,
	} = await import("@updatenight/payments");
	try {
		return c.json(await createDealSlotCheckout(slot, onboardToken, successUrl));
	} catch (error) {
		// No checkout was started, so the row that waited for it goes again.
		await Sponsorship.deleteOne({ onboardToken, status: "pending" });
		if (error instanceof CheckoutNotConfiguredError) {
			return c.json(
				{
					error: "Checkout is not configured for this position.",
					reason: "not_configured",
				},
				503
			);
		}
		if (error instanceof CheckoutNotAvailableError) {
			return c.json({ error: "This position is not for sale." }, 400);
		}
		return c.json({ error: "Checkout failed" }, 502);
	}
}

export { dealsOwner };
