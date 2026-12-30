/**
 * The signed form link of a merchant: who it names, what it opens, and the
 * answer when it is refused. Shared by the deal form, the unsubscribe page
 * and the featured checkout (see deals-owner.ts for the rules).
 */
import {
	type DealTokenClaims,
	type DealTokenFailure,
	readDealTokenKeys,
	verifyDealToken,
} from "@updatenight/db/deal-tokens";
import type { DealKind } from "@updatenight/types/deals";
import type { Context } from "hono";
import {
	campaignTakesDeals,
	type FormCampaign,
	type FormMerchant,
	siteHost,
} from "../lib/deal-form.ts";
import type { AppEnv } from "../types.ts";

export type Ctx = Context<AppEnv>;
type Row = Record<string, unknown> & { _id: unknown };

export const NO_STORE = "no-store";
export const NO_REFERRER = "no-referrer";

export interface StoredContact {
	_id: unknown;
	consentAt?: Date | null;
	dealPassUntil?: Date | null;
	email?: string;
	merchantName?: string;
	merchantUrl: string;
	optedOut?: boolean;
}

export interface FormAccess {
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

export function refuse(c: Ctx, refusal: Refusal) {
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
export async function formAccess(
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

export function isRefusal(value: FormAccess | Refusal): value is Refusal {
	return "status" in value;
}

export async function jsonBody(
	c: Ctx
): Promise<Record<string, unknown> | null> {
	const body = (await c.req.json().catch(() => null)) as unknown;
	return body && typeof body === "object" && !Array.isArray(body)
		? (body as Record<string, unknown>)
		: null;
}
