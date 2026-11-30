// The referral program: the rules that the web app, the API and the payment
// code share. Everything here is pure and safe to load in a browser.
//
// Every value that reaches these functions (a path segment, a query value, a
// cookie) comes from the visitor and is treated as untrusted: it is accepted
// only when it has exactly the shape this file allows.

/** First-party cookie that remembers the first referral link a visitor used. */
export const REFERRAL_COOKIE = "un_ref";
/** The cookie lives 60 days. */
export const REFERRAL_COOKIE_MAX_AGE_SECONDS = 60 * 24 * 60 * 60;
/** `?ref=<code>` on any page. */
export const REFERRAL_QUERY_PARAM = "ref";
/** A paid order must stay unrefunded this long before the referrer is rewarded. */
export const REFERRAL_REFUND_WINDOW_DAYS = 14;
/** At most this many rewarded referrals per referrer in any 365 days. */
export const REFERRAL_YEARLY_REWARD_CAP = 12;
/** Length of the free Pro month a reward gives. */
export const REFERRAL_REWARD_DAYS = 30;
/** A referrer and a new account on the same device this close together are one person. */
export const REFERRAL_SAME_DEVICE_WINDOW_HOURS = 24;
/** Billing changes for rewards happen only while this setting is "true". */
export const REFERRAL_REWARDS_SWITCH = "REFERRAL_REWARDS_ENABLED";
/** The Polar discount a referred user gets on the first month of Pro. */
export const REFERRAL_DISCOUNT_SETTING = "REFERRAL_DISCOUNT_ID";

const DAY_MS = 24 * 60 * 60 * 1000;

export const REFERRAL_STATUSES = [
	"pending",
	"qualified",
	"rewarded",
	"rejected",
] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

/**
 * How the visitor arrived: `invite` through `/r/<code>`, `share` through
 * `?ref=<code>` on a shared page. A badge ref is a traffic source only and
 * never gets a Referral row.
 */
export const REFERRAL_SOURCES = ["invite", "share"] as const;
export type ReferralSource = (typeof REFERRAL_SOURCES)[number];

export const REFERRAL_REJECTED_REASONS = [
	"self_referral_email",
	"self_referral_device",
	"refunded",
	"yearly_cap",
	"admin",
] as const;
export type ReferralRejectedReason = (typeof REFERRAL_REJECTED_REASONS)[number];

export interface ReferralCode {
	_id: string;
	code: string;
	createdAt: Date;
	userId: string;
}

export interface Referral {
	_id: string;
	code: string;
	createdAt: Date;
	/** Keyed hash of the address the account was created from, never the address. */
	ipHash?: string;
	/** The first paid order of the referred user. */
	orderId?: string;
	/** When that order was paid. The reward is due 14 days later. */
	qualifiedAt?: Date;
	referredUserId: string;
	referrerUserId: string;
	rejectedReason?: ReferralRejectedReason;
	rewardedAt?: Date;
	source: ReferralSource;
	status: ReferralStatus;
}

export type ReferralRef =
	| { code: string; kind: "code"; source: ReferralSource }
	| { kind: "badge"; slug: string };

// Codes are 8 characters from an alphabet without look-alikes (no 0, o, 1, l
// or i), so a code can be read out and typed.
export const REFERRAL_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const REFERRAL_CODE_LENGTH = 8;
const CODE_PATTERN = /^[a-hjkmnp-z2-9]{8}$/;
const BADGE_PATTERN = /^badge-([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const SHARE_SUFFIX = ".share";
// Longer input is refused before any pattern runs.
const MAX_REF_LENGTH = 96;

/** The code in its stored form, or null when the value is not a code. */
export function normalizeReferralCode(value: unknown): string | null {
	if (typeof value !== "string" || value.length !== REFERRAL_CODE_LENGTH) {
		return null;
	}
	const code = value.toLowerCase();
	return CODE_PATTERN.test(code) ? code : null;
}

function parseBadgeRef(value: string): ReferralRef | null {
	const slug = BADGE_PATTERN.exec(value)?.[1];
	return slug ? { kind: "badge", slug } : null;
}

/**
 * Reads a `?ref=` value: a referral code or `badge-<slug>`. Anything else,
 * including a value that only contains one, gives null.
 */
export function parseReferralQuery(value: unknown): ReferralRef | null {
	if (typeof value !== "string" || value.length > MAX_REF_LENGTH) {
		return null;
	}
	const code = normalizeReferralCode(value);
	if (code) {
		return { kind: "code", code, source: "share" };
	}
	return parseBadgeRef(value.toLowerCase());
}

/** Reads the code of an invite link, `/r/<code>`. */
export function parseReferralPath(value: unknown): ReferralRef | null {
	const code = normalizeReferralCode(value);
	return code ? { kind: "code", code, source: "invite" } : null;
}

/** The cookie text for a ref. Only this function writes cookie values. */
export function encodeReferralCookie(ref: ReferralRef): string {
	if (ref.kind === "badge") {
		return `badge-${ref.slug}`;
	}
	return ref.source === "share" ? `${ref.code}${SHARE_SUFFIX}` : ref.code;
}

/**
 * Reads the `un_ref` cookie. The cookie is sent by the browser, so it is
 * parsed as strictly as a query value: only what `encodeReferralCookie`
 * writes is accepted.
 */
export function parseReferralCookie(value: unknown): ReferralRef | null {
	if (typeof value !== "string" || value.length > MAX_REF_LENGTH) {
		return null;
	}
	if (value.endsWith(SHARE_SUFFIX)) {
		const code = value.slice(0, -SHARE_SUFFIX.length);
		// The stored form is exact: no upper case and nothing around it.
		return normalizeReferralCode(code) === code
			? { kind: "code", code, source: "share" }
			: null;
	}
	if (normalizeReferralCode(value) === value) {
		return { kind: "code", code: value, source: "invite" };
	}
	return parseBadgeRef(value);
}

/** What is stored on a new user as `referredBy`. */
export function referredByValue(ref: ReferralRef): string {
	return ref.kind === "badge" ? `badge-${ref.slug}` : ref.code;
}

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const TRAILING_SLASHES = /\/+$/;

/**
 * An email address reduced to the mailbox it reaches, to compare two
 * accounts: lower case, no `+tag`, and no dots for Gmail. Null when the value
 * is not an address.
 */
export function normalizeReferralEmail(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const email = value.trim().toLowerCase();
	const at = email.lastIndexOf("@");
	if (at <= 0 || at === email.length - 1) {
		return null;
	}
	let local = email.slice(0, at);
	let domain = email.slice(at + 1);
	const plus = local.indexOf("+");
	if (plus > 0) {
		local = local.slice(0, plus);
	}
	if (GMAIL_DOMAINS.has(domain)) {
		local = local.replaceAll(".", "");
		domain = "gmail.com";
	}
	return local ? `${local}@${domain}` : null;
}

/**
 * A label for a referred friend that names nobody: the first two letters of
 * the name (or of the mailbox) and three dots. Made on the server.
 */
export function maskReferralLabel(
	name: string | null | undefined,
	email: string | null | undefined
): string {
	const source = name?.trim() || email?.split("@")[0]?.trim() || "";
	const letters = Array.from(source)
		.filter((character) => LETTER_OR_DIGIT.test(character))
		.slice(0, 2)
		.join("")
		.toLowerCase();
	return `${letters || "friend"}•••`;
}

/** When the reward of a referral that qualified at `qualifiedAt` is due. */
export function referralRewardDueAt(qualifiedAt: Date): Date {
	return new Date(qualifiedAt.getTime() + REFERRAL_REFUND_WINDOW_DAYS * DAY_MS);
}

/** True when the setting value switches reward granting on. Only "true" does. */
export function referralRewardsEnabled(value: string | undefined): boolean {
	return value?.trim() === "true";
}

/** The invite link of a code on the given site. */
export function referralLink(siteUrl: string, code: string): string {
	return `${siteUrl.replace(TRAILING_SLASHES, "")}/r/${code}`;
}
