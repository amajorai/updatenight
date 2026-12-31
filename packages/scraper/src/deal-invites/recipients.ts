/**
 * Who gets a campaign's invite or reminder. Pure rules over rows the store
 * read, so every rule is tested without a database.
 */
import type { OutboundEmailKind } from "@updatenight/types/deals";
import { DEFAULT_CONTACT_KIND, FREE_MAIL_DOMAINS } from "./config.ts";
import { routeFor } from "./route.ts";
import type {
	CampaignDealRef,
	InviteCampaign,
	InviteContact,
} from "./store.ts";

export const SKIP_REASONS = [
	"opted out",
	"bounced",
	"complained",
	"no email source",
	"security.txt source",
	"invalid address",
	"free mail domain",
	"duplicate address",
	"kind not in campaign",
	"has a deal",
	"already invited",
	"already reminded",
	"not invited yet",
	"no consent, cold path off",
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

const EMAIL_RE = /^[^\s@<>"',;]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i;
const WWW_RE = /^www\./;
const SECURITY_TXT_RE = /(?:^|\/)security\.txt(?:$|[?#])/i;
const FREE_MAIL = new Set(FREE_MAIL_DOMAINS);

/** The domain of an address in lower case, or null when it is not one. */
export function emailDomain(email: string): string | null {
	const match = EMAIL_RE.exec(email.trim());
	return match?.[1] ? match[1].toLowerCase() : null;
}

/** True for a free mail domain or any subdomain of one. */
export function isFreeMailDomain(domain: string): boolean {
	const lower = domain.toLowerCase();
	if (FREE_MAIL.has(lower)) {
		return true;
	}
	for (const free of FREE_MAIL) {
		if (lower.endsWith(`.${free}`)) {
			return true;
		}
	}
	return false;
}

/** True when the address was read from a security.txt file. */
export function isSecurityTxtSource(source: string): boolean {
	let path = source.trim();
	try {
		path = new URL(path).pathname;
	} catch {
		// Not a URL: test the text as given.
	}
	return SECURITY_TXT_RE.test(path);
}

/** The host of a merchant URL without "www.", to match deals to contacts. */
export function merchantKey(url: string): string {
	try {
		return new URL(url.trim()).hostname.toLowerCase().replace(WWW_RE, "");
	} catch {
		return url.trim().toLowerCase();
	}
}

/**
 * A merchant counts as listed when it has a deal in the campaign that is
 * published, or that it (or an admin) submitted and nobody rejected.
 * A scraped draft does not count: inviting the merchant to list its own
 * deal is the point of the invite. A member's draft does not count either:
 * anybody can propose one, so it must not keep the merchant from its invite.
 */
export function listedMerchantKeys(deals: CampaignDealRef[]): Set<string> {
	const keys = new Set<string>();
	for (const deal of deals) {
		if (deal.rejected) {
			continue;
		}
		if (
			deal.status === "published" ||
			!(deal.source === "scraped" || deal.source === "member")
		) {
			keys.add(merchantKey(deal.merchantUrl));
		}
	}
	return keys;
}

export interface SelectionInput {
	campaign: InviteCampaign;
	/**
	 * The cold route's off switch (config.coldPathEnabled). While false,
	 * a contact without consent is skipped: it could only go cold.
	 */
	coldPathEnabled: boolean;
	contacts: InviteContact[];
	/** Contacts with a counted invite of this campaign. */
	invitedIds: Set<string>;
	kind: OutboundEmailKind;
	/** Merchant keys (merchantKey) with a listed deal in the campaign. */
	listedMerchants: Set<string>;
	/** Contacts with a counted reminder of this campaign. */
	remindedIds: Set<string>;
}

export interface Selection {
	/** Contacts that pass every rule, in send order. */
	eligible: InviteContact[];
	skipped: Partial<Record<SkipReason, number>>;
}

function wasInvited(contact: InviteContact, input: SelectionInput): boolean {
	return (
		input.invitedIds.has(contact._id) ||
		(contact.invitedCampaignIds ?? []).includes(input.campaign._id)
	);
}

/** The first rule a contact fails, or null when it may be mailed. */
export function skipReason(
	contact: InviteContact,
	input: SelectionInput
): SkipReason | null {
	const reason = ruleReason(contact, input);
	if (reason) {
		return reason;
	}
	if (!input.coldPathEnabled && routeFor(contact) === "cold") {
		return "no consent, cold path off";
	}
	return null;
}

/** The address, source, kind and history rules, before the route. */
function ruleReason(
	contact: InviteContact,
	input: SelectionInput
): SkipReason | null {
	if (contact.optedOut) {
		return "opted out";
	}
	if (contact.bounced) {
		return "bounced";
	}
	if (contact.complained) {
		return "complained";
	}
	const source = contact.emailSource?.trim();
	if (!source) {
		return "no email source";
	}
	if (isSecurityTxtSource(source)) {
		return "security.txt source";
	}
	const domain = emailDomain(contact.email);
	if (!domain) {
		return "invalid address";
	}
	if (isFreeMailDomain(domain)) {
		return "free mail domain";
	}
	if (!input.campaign.kinds.includes(contact.kind ?? DEFAULT_CONTACT_KIND)) {
		return "kind not in campaign";
	}
	if (input.listedMerchants.has(merchantKey(contact.merchantUrl))) {
		return "has a deal";
	}
	const invited = wasInvited(contact, input);
	if (input.kind === "invite") {
		return invited ? "already invited" : null;
	}
	if (input.remindedIds.has(contact._id)) {
		return "already reminded";
	}
	// A reminder follows an invite of the same campaign.
	return invited ? null : "not invited yet";
}

function addressOf(contact: InviteContact): string {
	return contact.email.trim().toLowerCase();
}

/** What a contact's own history says about its address, or null. */
function historyReason(
	contact: InviteContact,
	input: SelectionInput
): SkipReason | null {
	if (contact.optedOut) {
		return "opted out";
	}
	if (contact.complained) {
		return "complained";
	}
	if (contact.bounced) {
		return "bounced";
	}
	if (input.kind === "invite") {
		return wasInvited(contact, input) ? "already invited" : null;
	}
	return input.remindedIds.has(contact._id) ? "already reminded" : null;
}

/**
 * Addresses that get no email because of any contact that has them. A person
 * unsubscribes an address, not one of the shops behind it, and gets one
 * invite and one reminder of a campaign however many shops share it.
 */
function heldAddresses(input: SelectionInput): Map<string, SkipReason> {
	const held = new Map<string, SkipReason>();
	for (const contact of input.contacts) {
		const address = addressOf(contact);
		const reason = historyReason(contact, input);
		if (reason && !held.has(address)) {
			held.set(address, reason);
		}
	}
	return held;
}

function lastInvitedTime(contact: InviteContact): number {
	return contact.lastInvitedAt ? contact.lastInvitedAt.getTime() : 0;
}

/**
 * Applies every rule. Send order: never invited first, then longest since
 * the last invite, then by merchant URL so a run is repeatable. When two
 * contacts share an address only the first one is kept, and none when the
 * address itself may not be mailed (heldAddresses).
 */
export function selectRecipients(input: SelectionInput): Selection {
	const ordered = [...input.contacts].sort(
		(a, b) =>
			lastInvitedTime(a) - lastInvitedTime(b) ||
			a.merchantUrl.localeCompare(b.merchantUrl) ||
			a._id.localeCompare(b._id)
	);
	const eligible: InviteContact[] = [];
	const skipped: Partial<Record<SkipReason, number>> = {};
	const held = heldAddresses(input);
	const seen = new Set<string>();
	for (const contact of ordered) {
		const address = addressOf(contact);
		let reason = skipReason(contact, input) ?? held.get(address) ?? null;
		if (!reason && seen.has(address)) {
			reason = "duplicate address";
		}
		if (reason) {
			skipped[reason] = (skipped[reason] ?? 0) + 1;
			continue;
		}
		seen.add(address);
		eligible.push(contact);
	}
	return { eligible, skipped };
}
