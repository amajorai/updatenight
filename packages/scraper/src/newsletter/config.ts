/**
 * Settings of the newsletter, read from the environment. A wrong value
 * throws NewsletterConfigError with the name of the setting: nothing is
 * sent on a guess.
 *
 * - NEWSLETTER_ENABLED=true          the server makes each issue when it is due
 * - NEWSLETTER_SEND_ENABLED=true     due issues are delivered to readers; while
 *                                    it is off they stay drafts an admin can read.
 *                                    Reader mail also needs
 *                                    NEWSLETTER_PUBLIC_ENABLED=true (the public
 *                                    pages its links open, automation.ts)
 * - NEWSLETTER_TIMEZONE=Asia/Singapore   the clock the send times are in
 * - NEWSLETTER_WEEKLY_DAY=6          day of the weekly digest, 0 is Sunday
 * - NEWSLETTER_WEEKLY_HOUR=10        hour of the weekly digest (0 to 23)
 * - NEWSLETTER_DAILY_HOUR=20         hour of the daily digest (0 to 23)
 * - NEWSLETTER_FOR_YOU_ENABLED=true  offers the For You edition to members
 *                                    (for-you-switch.ts); off when unset
 * - NEWSLETTER_FROM="Update Night <hello@updatenight.com>"   the sender; its
 *                                    domain must be verified in useSend
 * - NEWSLETTER_REPLY_TO=hello@updatenight.com
 * - NEWSLETTER_SEND_PER_SECOND=1     emails handed to useSend per second. Its
 *                                    limit (2 a second) is shared by the whole
 *                                    team, sign-in mail included, so a higher
 *                                    rate would hold that mail up
 * - NEWSLETTER_WRITER=ai             "ai" lets the model write the words (with
 *                                    the fixed wording as fallback), "rules"
 *                                    never asks a model
 * - NEWSLETTER_PUBLIC_SITE_URL, NEWSLETTER_PUBLIC_API_URL   where links point.
 *                                    The site address falls back to SITE_URL,
 *                                    the one site address of the server
 *                                    (packages/env/src/site.ts), so mails
 *                                    follow a move of the site without a
 *                                    setting of their own
 * - NEWSLETTER_USESEND_API_KEY       the useSend sending key of the newsletter,
 *                                    scoped to updatenight.com, a key of its
 *                                    own and not the account mail key
 * - USESEND_URL                      the useSend address, https://send.amajor.ai
 *                                    when unset
 * - NEWSLETTER_TOKEN_SECRET          signs every link (newsletter-tokens)
 * - NEWSLETTER_EMAIL_WEBHOOK_SECRET  checks useSend's event webhook (the
 *                                    whsec_ signing secret of the webhook)
 *
 * Opens and clicks are counted by our own pixel and links, so useSend's open
 * and click tracking stays off for the sending domain (it would rewrite our
 * links a second time).
 */
import { SITE_URL_ENV, serverSiteUrl } from "@updatenight/env/site";
import type { NewsletterKind } from "@updatenight/types/newsletter";

export interface NewsletterSettings {
	apiUrl: string;
	dailyHour: number;
	enabled: boolean;
	from: string;
	replyTo: string;
	sendEnabled: boolean;
	sendPerSecond: number;
	siteUrl: string;
	timezone: string;
	weeklyDay: number;
	weeklyHour: number;
	writer: "ai" | "rules";
}

export class NewsletterConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "NewsletterConfigError";
	}
}

type Env = Record<string, string | undefined>;

export const NEWSLETTER_USESEND_KEY_ENV = "NEWSLETTER_USESEND_API_KEY";
export const NEWSLETTER_USESEND_URL_ENV = "USESEND_URL";
export const NEWSLETTER_WEBHOOK_SECRET_ENV = "NEWSLETTER_EMAIL_WEBHOOK_SECRET";
export const DEFAULT_API_URL = "https://api.updatenight.com";
export const DEFAULT_FROM = "Update Night <hello@updatenight.com>";
export const DEFAULT_REPLY_TO = "hello@updatenight.com";
export const DEFAULT_TIMEZONE = "Asia/Singapore";

/** The true sender name and address every email carries (Spam Control Act). */
export const SENDER_LINE = "Update Night, A Major Pte. Ltd., Singapore";

/**
 * How many picks an issue holds at most, per kind. For You holds the pool
 * that each reader's own picks are taken from (for-you-content.ts).
 */
export const ISSUE_SIZES: Record<
	NewsletterKind,
	{ news: number; tools: number; trending: number }
> = {
	weekly: { tools: 6, news: 7, trending: 4 },
	daily: { tools: 3, news: 5, trending: 2 },
	"for-you": { tools: 30, news: 20, trending: 0 },
};

/** An issue with fewer picks than this in total is not worth an email. */
export const MIN_ISSUE_PICKS: Record<NewsletterKind, number> = {
	weekly: 4,
	daily: 3,
	"for-you": 4,
};

const TRAILING_SLASHES_RE = /\/+$/;
/** Hosts of this machine: the only ones a link may reach over plain http. */
export const LOCAL_HOSTS: ReadonlySet<string> = new Set([
	"localhost",
	"127.0.0.1",
]);
const FROM_RE = /^[^<>\r\n]{1,80}<[^\s@<>"',;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+>$/i;
const ADDRESS_RE = /^[^\s@<>"',;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

function setting(source: Env, name: string): string {
	return source[name]?.trim() ?? "";
}

function flag(source: Env, name: string): boolean {
	const raw = setting(source, name);
	if (raw && raw !== "true" && raw !== "false") {
		throw new NewsletterConfigError(`${name} must be true or false`);
	}
	return raw === "true";
}

function wholeNumber(
	source: Env,
	name: string,
	fallback: number,
	range: { max: number; min: number }
): number {
	const raw = setting(source, name);
	if (!raw) {
		return fallback;
	}
	const value = Number(raw);
	if (!(Number.isInteger(value) && value >= range.min && value <= range.max)) {
		throw new NewsletterConfigError(
			`${name} must be a whole number from ${range.min} to ${range.max}`
		);
	}
	return value;
}

/**
 * The origin of a public address. Links in an email must be https and name
 * a host only: no path, query, user name or port tricks from a setting.
 * Plain http is allowed for this machine only, and never in production.
 */
export function newsletterOrigin(
	name: string,
	value: string,
	production: boolean
): string {
	const text = value.trim().replace(TRAILING_SLASHES_RE, "");
	if (!URL.canParse(text)) {
		throw new NewsletterConfigError(`${name} is not a web address`);
	}
	const url = new URL(text);
	const local = !production && LOCAL_HOSTS.has(url.hostname);
	if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
		throw new NewsletterConfigError(`${name} must start with https://`);
	}
	if (url.username || url.password || url.search || url.hash) {
		throw new NewsletterConfigError(`${name} must be an origin only`);
	}
	if (url.pathname !== "/" && url.pathname !== "") {
		throw new NewsletterConfigError(`${name} must not hold a path`);
	}
	return url.origin;
}

function timezone(source: Env): string {
	const zone = setting(source, "NEWSLETTER_TIMEZONE") || DEFAULT_TIMEZONE;
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: zone });
	} catch {
		throw new NewsletterConfigError(
			"NEWSLETTER_TIMEZONE must be a time zone name such as Asia/Singapore"
		);
	}
	return zone;
}

function sender(source: Env): string {
	const from = setting(source, "NEWSLETTER_FROM") || DEFAULT_FROM;
	if (!FROM_RE.test(from)) {
		throw new NewsletterConfigError(
			'NEWSLETTER_FROM must look like "Name <address@domain>"'
		);
	}
	return from;
}

function replyTo(source: Env): string {
	const address = setting(source, "NEWSLETTER_REPLY_TO") || DEFAULT_REPLY_TO;
	if (!ADDRESS_RE.test(address)) {
		throw new NewsletterConfigError(
			"NEWSLETTER_REPLY_TO must be one plain address"
		);
	}
	return address;
}

function writer(source: Env): "ai" | "rules" {
	const raw = setting(source, "NEWSLETTER_WRITER") || "ai";
	if (raw !== "ai" && raw !== "rules") {
		throw new NewsletterConfigError(
			'NEWSLETTER_WRITER must be "ai" or "rules"'
		);
	}
	return raw;
}

// NEWSLETTER_PUBLIC_SITE_URL when it is set, else the server's one site
// address (SITE_URL, https://app.updatenight.com when unset). A fault names
// the setting the value came from.
function siteUrl(source: Env, production: boolean): string {
	const own = setting(source, "NEWSLETTER_PUBLIC_SITE_URL");
	return own
		? newsletterOrigin("NEWSLETTER_PUBLIC_SITE_URL", own, production)
		: newsletterOrigin(SITE_URL_ENV, serverSiteUrl(source), production);
}

export function loadNewsletterSettings(
	source: Env = process.env
): NewsletterSettings {
	const production = setting(source, "NODE_ENV") === "production";
	return {
		enabled: flag(source, "NEWSLETTER_ENABLED"),
		sendEnabled: flag(source, "NEWSLETTER_SEND_ENABLED"),
		timezone: timezone(source),
		weeklyDay: wholeNumber(source, "NEWSLETTER_WEEKLY_DAY", 6, {
			min: 0,
			max: 6,
		}),
		weeklyHour: wholeNumber(source, "NEWSLETTER_WEEKLY_HOUR", 10, {
			min: 0,
			max: 23,
		}),
		dailyHour: wholeNumber(source, "NEWSLETTER_DAILY_HOUR", 20, {
			min: 0,
			max: 23,
		}),
		from: sender(source),
		replyTo: replyTo(source),
		sendPerSecond: wholeNumber(source, "NEWSLETTER_SEND_PER_SECOND", 1, {
			min: 1,
			max: 20,
		}),
		writer: writer(source),
		siteUrl: siteUrl(source, production),
		apiUrl: newsletterOrigin(
			"NEWSLETTER_PUBLIC_API_URL",
			setting(source, "NEWSLETTER_PUBLIC_API_URL") || DEFAULT_API_URL,
			production
		),
	};
}

/** The useSend sending key of the newsletter, NEWSLETTER_USESEND_API_KEY. */
export function newsletterProviderKey(source: Env = process.env): string {
	return setting(source, NEWSLETTER_USESEND_KEY_ENV);
}

/** The useSend address of the newsletter; blank means the default. */
export function newsletterProviderUrl(source: Env = process.env): string {
	return setting(source, NEWSLETTER_USESEND_URL_ENV);
}
