/**
 * Deals: yearly campaigns (12.12, BFCM and so on), the deals listed for
 * them, the merchants that are invited to list one, and the log of every
 * invite email. Names follow the deals contract (deals-contract.md).
 */

/** The country value of a deal that is valid in every country. */
export const WORLDWIDE = "WW" as const;

/** Southeast Asian countries (ISO 3166 alpha-2), Singapore first. */
export const SEA_COUNTRIES = [
	"SG",
	"MY",
	"ID",
	"TH",
	"PH",
	"VN",
	"BN",
	"KH",
	"LA",
	"MM",
	"TL",
] as const;

/** An ISO 3166 alpha-2 code in upper case, or "WW" for worldwide. */
export const DEAL_COUNTRY_PATTERN = /^[A-Z]{2}$/;

export const DEAL_KINDS = ["software", "shop"] as const;
export type DealKind = (typeof DEAL_KINDS)[number];

export const DEAL_STATUSES = ["draft", "published", "expired"] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

/**
 * Who put the deal in: the scraper, the merchant's own form, a signed-in
 * member's proposal, or an admin.
 */
export const DEAL_SOURCES = ["scraped", "owner", "member", "admin"] as const;
export type DealSource = (typeof DEAL_SOURCES)[number];

/**
 * The paid position of a deal. "none" is a free listing, "featured" and
 * "hero" are bought per campaign, "pass" is the yearly Deal Pass.
 * Public order: hero, pass, featured, then the rest (newest first).
 */
export const DEAL_FEATURED_TIERS = [
	"none",
	"featured",
	"hero",
	"pass",
] as const;
export type DealFeaturedTier = (typeof DEAL_FEATURED_TIERS)[number];

/**
 * "upcoming": inviteAt not reached. "open": inviteAt reached, deals are
 * collected and shown. "closed": past endsAt. Moved by the calendar job.
 */
export const CAMPAIGN_STATUSES = ["upcoming", "open", "closed"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Days before startsAt when invites and reminders go out by default. */
export const CAMPAIGN_INVITE_DAYS_BEFORE = 30;
export const CAMPAIGN_REMINDER_DAYS_BEFORE = 7;

/**
 * How a merchant opted in to campaign mail: it submitted a deal, claimed
 * its listing, bought a deal slot, or ticked "invite me to future sales".
 * Only a contact with a consent source and time may get mail through
 * useSend; scraped addresses without one go through the cold provider.
 */
export const MERCHANT_CONSENT_SOURCES = [
	"deal_submitted",
	"listing_claimed",
	"slot_purchased",
	"invite_checkbox",
] as const;
export type MerchantConsentSource = (typeof MERCHANT_CONSENT_SOURCES)[number];

export const OUTBOUND_EMAIL_KINDS = ["invite", "reminder"] as const;
export type OutboundEmailKind = (typeof OUTBOUND_EMAIL_KINDS)[number];

export const OUTBOUND_EMAIL_STATUSES = [
	"dry-run",
	"queued",
	"sent",
	"bounced",
	"complained",
	"failed",
] as const;
export type OutboundEmailStatus = (typeof OUTBOUND_EMAIL_STATUSES)[number];

export interface Campaign {
	_id: string;
	countries: string[];
	createdAt?: Date;
	description?: string;
	endsAt: Date;
	/** When invites start. Defaults to 30 days before startsAt. */
	inviteAt: Date;
	kinds: DealKind[];
	name: string;
	/** When reminders go out. Defaults to 7 days before startsAt. */
	reminderAt: Date;
	/** Set when the invite sender stopped; no invite goes out while set. */
	sendingStopAt?: Date;
	/** Why the invite sender stopped this campaign (bounce or complaint rate). */
	sendingStopReason?: string;
	slug: string;
	startsAt: Date;
	status: CampaignStatus;
	updatedAt?: Date;
}

export interface Deal {
	_id: string;
	affiliateUrl?: string;
	campaignId: string;
	/** A catalog category slug, for the category filter of /deals. */
	category?: string;
	clicks: number;
	code?: string;
	/** ISO 3166 alpha-2 codes, or "WW" for worldwide. */
	countries: string[];
	createdAt?: Date;
	dealUrl: string;
	discountPercent?: number;
	endsAt: Date;
	/** The catalog entry of the merchant, when it has one. */
	entryId?: string;
	featured: DealFeaturedTier;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	/** The account of the member that proposed it, for source "member". */
	proposedBy?: string;
	/** When an admin (or the owner check) published it. */
	publishedAt?: Date;
	/** Set when an admin rejects it; the scraper does not draft it again. */
	rejectedAt?: Date;
	source: DealSource;
	/** The page the scraper found the deal on. */
	sourcePageUrl?: string;
	/** The Sponsorship that paid for the featured position, when one did. */
	sponsorshipId?: string;
	startsAt: Date;
	status: DealStatus;
	updatedAt?: Date;
}

/** The published catalog entry of a deal's merchant, for the deal card. */
export interface DealEntry {
	kind: string;
	/** The brand logo of the entry, when its brand has one. */
	logo?: string;
	name: string;
	slug: string;
}

/** What GET /api/deals returns per deal: no admin or source fields. */
export interface DealPublic {
	_id: string;
	affiliateUrl?: string;
	campaignId: string;
	category?: string;
	code?: string;
	countries: string[];
	dealUrl: string;
	discountPercent?: number;
	endsAt: Date;
	/** Set when entryId points to a published catalog entry. */
	entry?: DealEntry;
	entryId?: string;
	featured: DealFeaturedTier;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	startsAt: Date;
}

export interface MerchantContact {
	_id: string;
	bounced: boolean;
	bouncedAt?: Date;
	complained?: boolean;
	/** When the merchant opted in to campaign mail; unset for scraped ones. */
	consentAt?: Date;
	/** How the merchant opted in; set together with consentAt. */
	consentSource?: MerchantConsentSource;
	/** The end of a paid Deal Pass; its deals are featured as "pass" until then. */
	dealPassUntil?: Date;
	email: string;
	/** The public page the address was found on. */
	emailSource: string;
	invitedCampaignIds: string[];
	lastInvitedAt?: Date;
	merchantName?: string;
	merchantUrl: string;
	optedOut: boolean;
	optedOutAt?: Date;
}

export interface OutboundEmail {
	_id: string;
	campaignId: string;
	createdAt?: Date;
	error?: string;
	kind: OutboundEmailKind;
	merchantContactId: string;
	provider?: string;
	/** The provider's message id. */
	providerId?: string;
	sentAt?: Date;
	status: OutboundEmailStatus;
	subject: string;
	templateVersion: string;
	to: string;
}
