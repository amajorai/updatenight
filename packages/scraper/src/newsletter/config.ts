/**
 * Settings of the newsletter, read from the environment. A wrong value
 * throws NewsletterConfigError with the name of the setting: nothing is
 * sent on a guess.
 *
 * - NEWSLETTER_ENABLED=true          the server makes each issue when it is due
 * - NEWSLETTER_SEND_ENABLED=true     due issues are delivered to readers; while
 *                                    it is off they stay drafts an admin can read
 * - NEWSLETTER_TIMEZONE=Asia/Singapore   the clock the send times are in
 * - NEWSLETTER_WEEKLY_DAY=6          day of the weekly digest, 0 is Sunday
 * - NEWSLETTER_WEEKLY_HOUR=10        hour of the weekly digest (0 to 23)
 * - NEWSLETTER_DAILY_HOUR=20         hour of the daily digest (0 to 23)
 * - NEWSLETTER_FROM="Update Night <digest@updatenight.com>"
 * - NEWSLETTER_REPLY_TO=hello@updatenight.com
 * - NEWSLETTER_SEND_PER_SECOND=1     emails handed to the provider per second.
 *                                    Our useSend sends one email a second from
 *                                    a queue that sign-in mail shares, so a
 *                                    higher rate would hold that mail up
 * - NEWSLETTER_WRITER=ai             "ai" lets the model write the words (with
 *                                    the fixed wording as fallback), "rules"
 *                                    never asks a model
 * - NEWSLETTER_PUBLIC_SITE_URL, NEWSLETTER_PUBLIC_API_URL   where links point
 * - NEWSLETTER_USESEND_API_KEY       the useSend key (USESEND_API_KEY when unset)
 * - USESEND_URL=https://app.usesend.com   a self-hosted useSend, when there is one
 * - NEWSLETTER_TOKEN_SECRET          signs every link (newsletter-tokens)
 * - NEWSLETTER_EMAIL_WEBHOOK_SECRET  checks useSend's event webhook (the
 *                                    signing secret of the webhook)
 *
 * Opens and clicks are counted by our own pixel and links, so useSend's open
 * and click tracking stays off for the sending domain (it would rewrite our
 * links a second time).
 */
import {
	readUseSendUrl,
	type UseSendUrlExtra,
	type UseSendUrlFault,
} from "@updatenight/email/usesend";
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
export const NEWSLETTER_WEBHOOK_SECRET_ENV = "NEWSLETTER_EMAIL_WEBHOOK_SECRET";
export const DEFAULT_SITE_URL = "https://app.updatenight.com";
export const DEFAULT_API_URL = "https://api.updatenight.com";
export const DEFAULT_FROM = "Update Night <digest@updatenight.com>";
export const DEFAULT_REPLY_TO = "hello@updatenight.com";
export const DEFAULT_TIMEZONE = "Asia/Singapore";

/** The true sender name and address every email carries (Spam Control Act). */
export const SENDER_LINE = "Update Night, A Major Pte. Ltd., Singapore";

/** How many picks an issue holds at most, per kind. */
export const ISSUE_SIZES: Record<
	NewsletterKind,
	{ news: number; tools: number; trending: number }
> = {
	weekly: { tools: 6, news: 7, trending: 4 },
	daily: { tools: 3, news: 5, trending: 2 },
};

/** An issue with fewer picks than this in total is not worth an email. */
export const MIN_ISSUE_PICKS: Record<NewsletterKind, number> = {
	weekly: 4,
	daily: 3,
};

const TRAILING_SLASHES_RE = /\/+$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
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
		siteUrl: newsletterOrigin(
			"NEWSLETTER_PUBLIC_SITE_URL",
			setting(source, "NEWSLETTER_PUBLIC_SITE_URL") || DEFAULT_SITE_URL,
			production
		),
		apiUrl: newsletterOrigin(
			"NEWSLETTER_PUBLIC_API_URL",
			setting(source, "NEWSLETTER_PUBLIC_API_URL") || DEFAULT_API_URL,
			production
		),
	};
}

/** The useSend key: the newsletter's own, else the one of the other mail. */
export function newsletterProviderKey(source: Env = process.env): string {
	return (
		setting(source, NEWSLETTER_USESEND_KEY_ENV) ||
		setting(source, "USESEND_API_KEY")
	);
}

/** What an admin reads for a USESEND_URL the newsletter does not take. */
const USESEND_URL_FAULTS: Record<UseSendUrlExtra | UseSendUrlFault, string> = {
	not_a_web_address: "USESEND_URL is not a web address",
	not_https: "USESEND_URL must start with https://",
	user_or_query: "USESEND_URL must be an origin only",
	path: "USESEND_URL must not hold a path",
};

/**
 * Where emails are handed to useSend: `<USESEND_URL>/api/v1/emails`, read by
 * the rule every sender shares (https, plain http for this machine only,
 * outside production). The newsletter is stricter in one thing: a setting
 * that holds more than an origin is refused, not cut down, as for the public
 * origins above. Nothing is sent on a guess.
 */
export function newsletterProviderUrl(source: Env = process.env): string {
	const production = setting(source, "NODE_ENV") === "production";
	const read = readUseSendUrl(setting(source, "USESEND_URL"), production);
	if (!read.ok) {
		throw new NewsletterConfigError(USESEND_URL_FAULTS[read.fault]);
	}
	if (read.extra) {
		throw new NewsletterConfigError(USESEND_URL_FAULTS[read.extra]);
	}
	return read.emailsUrl;
}
