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
import {
	DEAL_CHECKOUT_DOMAINS,
	DEAL_FORM_LIMITS,
	DEAL_SLOT_TIERS,
	DEAL_SLOTS,
	dealsCheckoutEnabled,
} from "@updatenight/config";
import { Hono } from "hono";
import {
	buildOwnerDeal,
	DealFormError,
	dealFormInput,
	formIssues,
	siteHost,
} from "../lib/deal-form.ts";
import {
	admitDealSubmit,
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";
import {
	type Ctx,
	type FormAccess,
	formAccess,
	isRefusal,
	jsonBody,
	NO_REFERRER,
	NO_STORE,
	refuse,
} from "./deals-owner-access.ts";
import { dealsEmailEvents } from "./deals-owner-email-events.ts";
import { dealsUnsubscribe } from "./deals-owner-unsubscribe.ts";

const dealsOwner = new Hono<AppEnv>();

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

// Sub-routers mounted at "/", in the original order of registration.
dealsOwner.route("/", dealsUnsubscribe);
dealsOwner.route("/", dealsEmailEvents);

// The sponsorship checkout route starts the deal slots with it.
export { dealSlotCheckout } from "./deals-owner-checkout.ts";
export { dealsOwner };
