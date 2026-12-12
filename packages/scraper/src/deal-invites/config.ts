/**
 * Deal invite settings: the ramp-up caps, the bounce and complaint stop,
 * the sender line and the address rules.
 *
 * This branch has no provider that sends. Both routes (useSend for opted-in
 * contacts, cold for scraped ones) use the dry-run provider that writes
 * files, and runDealInvites refuses any other.
 */
import type { DealKind, OutboundEmailStatus } from "@updatenight/types/deals";
import type { ProviderRoute } from "./provider.ts";

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface DealInviteConfig {
	/** Rate of bounced emails above which a campaign stops (0.05 is 5%). */
	bounceStopRate: number;
	/**
	 * The off switch of the cold route (first invites to scraped addresses
	 * without consent). While it is false those contacts are skipped and
	 * sendRouted refuses them. Its provider is not chosen yet.
	 */
	coldPathEnabled: boolean;
	/** Rate of complaints above which a campaign stops (0.001 is 0.1%). */
	complaintStopRate: number;
	/**
	 * The From header per route. useSend mail uses the outreach subdomain
	 * hello.updatenight.com (OUTREACH_EMAIL_FROM replaces it), never the main
	 * domain; cold mail uses its own domain, never updatenight.com.
	 */
	fromByRoute: Record<ProviderRoute, string>;
	/** The cap after the ramp-up days. */
	fullDailyCap: number;
	/** The cap in the first rampDays of a campaign's sending. */
	rampDailyCap: number;
	/** How many UTC days, from a campaign's first email, use rampDailyCap. */
	rampDays: number;
	/** The rates are only judged once a campaign has sent this many emails. */
	stopMinSample: number;
}

export const DEFAULT_DEAL_INVITE_CONFIG: DealInviteConfig = {
	rampDays: 7,
	rampDailyCap: 50,
	fullDailyCap: 200,
	bounceStopRate: 0.05,
	complaintStopRate: 0.001,
	stopMinSample: 20,
	coldPathEnabled: false,
	fromByRoute: {
		optin: "Update Night Deals <deals@hello.updatenight.com>",
		// Placeholder until the owner picks the cold provider and its domain.
		cold: "Update Night Deals <deals@cold-domain.invalid>",
	},
};

/** The true sender name and address every email carries (Spam Control Act). */
export const SENDER_LINE = "Update Night, A Major Pte. Ltd., Singapore";

/** The lowest featured slot price, per merchant kind (deals plan pricing). */
export const FEATURED_PRICE_BY_KIND: Record<DealKind, string> = {
	software: "$29",
	shop: "S$39",
};

/**
 * Contacts have no kind of their own yet. Every contact today comes from the
 * software deal scraper, so a contact without one counts as software. When
 * shops arrive (deals plan phase 3) a contact kind replaces this default.
 */
export const DEFAULT_CONTACT_KIND: DealKind = "software";

/**
 * Statuses of emails that went out, or are about to. They count for the
 * daily cap, the ramp start and "already invited". Dry-run rows do not
 * count, so a dry run shows what a real run would do and can be repeated.
 * Failed rows do not count either: nothing reached the merchant.
 */
export const COUNTED_STATUSES: readonly OutboundEmailStatus[] = [
	"queued",
	"sent",
	"bounced",
	"complained",
];

/**
 * Free mail domains. Invites only go to business addresses on the
 * merchant's own domain or public profile, never to personal mailboxes.
 * The one list of them: add new ones here.
 */
export const FREE_MAIL_DOMAINS: readonly string[] = [
	"gmail.com",
	"googlemail.com",
	"yahoo.com",
	"yahoo.com.sg",
	"yahoo.co.uk",
	"ymail.com",
	"rocketmail.com",
	"hotmail.com",
	"hotmail.co.uk",
	"hotmail.sg",
	"outlook.com",
	"outlook.sg",
	"live.com",
	"live.com.sg",
	"msn.com",
	"icloud.com",
	"me.com",
	"mac.com",
	"aol.com",
	"gmx.com",
	"gmx.de",
	"gmx.net",
	"web.de",
	"mail.com",
	"proton.me",
	"protonmail.com",
	"pm.me",
	"tutanota.com",
	"tuta.io",
	"zohomail.com",
	"yandex.com",
	"yandex.ru",
	"mail.ru",
	"qq.com",
	"163.com",
	"126.com",
	"singnet.com.sg",
	"pacific.net.sg",
	"hey.com",
	"fastmail.com",
];
