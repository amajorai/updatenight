/**
 * Signed links of the newsletter. A reader has no password for the list, so
 * the token in a link is the only key, and every request that carries one
 * is checked here: signature, purpose and expiry.
 *
 * Layout (all ASCII, nothing to decode before the signature is checked):
 *   n1.<purpose>.<id>.<extra>.<expiry seconds or 0>.<signature>
 * - purpose "c": confirm the address of one subscriber (id). Expires.
 * - purpose "m": manage one subscriber (id): unsubscribe and the cadence
 *   settings. Never expires, because an unsubscribe link must keep working.
 *   The extra field is the delivery the link was sent with, or 0.
 * - purpose "o": the open pixel of one delivery (id).
 * - purpose "k": a click in one delivery (id) on the link with the index in
 *   the extra field. The address a reader lands on is read from the stored
 *   issue by that index; a token never carries an address.
 * - purposes "f", "r" and "j": turn off the follow, the reply or the job alert
 *   mails of one member (id). Never expire, like every unsubscribe link. They have the
 *   same key and the same rules, so they live here and not in a copy.
 * - purpose "x": stop outreach mail to one outreach target (id). Never
 *   expires.
 * The signature is HMAC-SHA256 over every other field. Each purpose signs
 * with its own key (derived from the server secret), so an open or click
 * token, which every mail scanner sees, can never unsubscribe or confirm.
 *
 * This file reads no database and writes no log line. Callers must not log
 * a token or the secret either.
 */
import { createHmac } from "node:crypto";
import { constantTimeEqual } from "./deal-tokens.ts";

export const NEWSLETTER_TOKEN_PURPOSES = [
	"confirm",
	"manage",
	"open",
	"click",
	"alert-follow",
	"alert-reply",
	"alert-job",
	"outreach-opt-out",
] as const;
export type NewsletterTokenPurpose = (typeof NEWSLETTER_TOKEN_PURPOSES)[number];

/** The env names of the signing secret and of the one it replaced. */
export const NEWSLETTER_TOKEN_SECRET_ENV = "NEWSLETTER_TOKEN_SECRET";
export const NEWSLETTER_TOKEN_PREVIOUS_SECRET_ENV =
	"NEWSLETTER_TOKEN_SECRET_PREVIOUS";

/** A shorter secret is refused: nothing is signed and nothing verifies. */
export const NEWSLETTER_TOKEN_MIN_SECRET_LENGTH = 32;
/** Longer input is refused before any work is done on it. */
export const NEWSLETTER_TOKEN_MAX_LENGTH = 160;
/**
 * How long a confirmation link works. The cap on confirmation emails per
 * mailbox counts over the same number of days (CONFIRM_WINDOW_MS in
 * packages/scraper/src/newsletter/mailbox-limits.ts is made from this
 * constant), so every email that still counts against the cap carries a
 * working link. A shorter link would let anybody who fills the cap of a
 * mailbox leave its owner with no way to confirm until the window ends.
 */
export const CONFIRM_TOKEN_DAYS = 30;
/** The highest link index a click token may carry. */
export const MAX_LINK_INDEX = 999;

const VERSION = "n1";
const PURPOSE_CODES: Record<NewsletterTokenPurpose, string> = {
	confirm: "c",
	manage: "m",
	open: "o",
	click: "k",
	"alert-follow": "f",
	"alert-reply": "r",
	"alert-job": "j",
	"outreach-opt-out": "x",
};
const NO_EXTRA = "0";
const NO_EXPIRY = "0";
const MS_PER_SECOND = 1000;
const MS_PER_DAY = 86_400_000;

// Strict and canonical: lower-case ids, no leading zeros, a 43 character
// unpadded base64url signature (32 bytes).
const TOKEN_RE =
	/^n1\.([cmokfrjx])\.([a-f0-9]{24})\.([a-f0-9]{24}|0|[1-9]\d{0,2})\.(0|[1-9]\d{0,11})\.([A-Za-z0-9_-]{43})$/;
const OBJECT_ID_RE = /^[a-f0-9]{24}$/;
const LINK_INDEX_RE = /^(0|[1-9]\d{0,2})$/;

export interface NewsletterTokenKeys {
	/** Signs new tokens and verifies. */
	current: string;
	/** Only verifies, so links signed before a rotation keep working. */
	previous?: string;
}

export interface NewsletterTokenClaims {
	/** The delivery a manage link was sent with, or null. */
	deliveryId: string | null;
	/** Set for a token that expires; null otherwise. */
	expiresAt: Date | null;
	/** The subscriber (confirm, manage), the delivery (open, click) or the member (alerts). */
	id: string;
	/** The link a click token is for; null for every other purpose. */
	linkIndex: number | null;
	purpose: NewsletterTokenPurpose;
}

export type NewsletterTokenFailure =
	| "not_configured"
	| "malformed"
	| "bad_signature"
	| "wrong_purpose"
	| "expired";

export type NewsletterTokenResult =
	| { claims: NewsletterTokenClaims; ok: true }
	| { ok: false; reason: NewsletterTokenFailure };

/** Thrown when a token cannot be signed. The message never holds a secret. */
export class NewsletterTokenError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "NewsletterTokenError";
	}
}

function usableSecret(value: string | undefined): string | undefined {
	const secret = value?.trim();
	return secret && secret.length >= NEWSLETTER_TOKEN_MIN_SECRET_LENGTH
		? secret
		: undefined;
}

/**
 * The signing keys from the environment, or null when the secret is missing
 * or too short. With null nothing is signed and every token is refused: the
 * routes fail closed and no email goes out.
 */
export function readNewsletterTokenKeys(
	env: Record<string, string | undefined> = process.env
): NewsletterTokenKeys | null {
	const current = usableSecret(env[NEWSLETTER_TOKEN_SECRET_ENV]);
	if (!current) {
		return null;
	}
	const previous = usableSecret(env[NEWSLETTER_TOKEN_PREVIOUS_SECRET_ENV]);
	return previous && previous !== current ? { current, previous } : { current };
}

function purposeOfCode(code: string): NewsletterTokenPurpose | null {
	for (const purpose of NEWSLETTER_TOKEN_PURPOSES) {
		if (PURPOSE_CODES[purpose] === code) {
			return purpose;
		}
	}
	return null;
}

// One key per purpose, so a signature made for one purpose is worthless for
// another even if the fields were the same.
function purposeKey(secret: string, purpose: NewsletterTokenPurpose): Buffer {
	return createHmac("sha256", secret)
		.update(`updatenight-newsletter-token-key\n${VERSION}\n${purpose}`)
		.digest();
}

type Fields = [id: string, extra: string, expiry: string];

function signature(
	secret: string,
	purpose: NewsletterTokenPurpose,
	fields: Fields
): Buffer {
	return createHmac("sha256", purposeKey(secret, purpose))
		.update(
			["updatenight-newsletter-token", VERSION, purpose, ...fields].join("\n")
		)
		.digest();
}

function assertKeys(
	keys: NewsletterTokenKeys | null
): asserts keys is NewsletterTokenKeys {
	if (!(keys && usableSecret(keys.current))) {
		throw new NewsletterTokenError(
			`${NEWSLETTER_TOKEN_SECRET_ENV} is not set or is shorter than ${NEWSLETTER_TOKEN_MIN_SECRET_LENGTH} characters`
		);
	}
}

function assertObjectId(name: string, value: string): string {
	if (typeof value !== "string" || !OBJECT_ID_RE.test(value)) {
		throw new NewsletterTokenError(
			`${name} is not a lower-case 24 character id`
		);
	}
	return value;
}

function build(
	keys: NewsletterTokenKeys | null,
	purpose: NewsletterTokenPurpose,
	fields: Fields
): string {
	assertKeys(keys);
	const signed = signature(keys.current.trim(), purpose, fields);
	return [
		VERSION,
		PURPOSE_CODES[purpose],
		...fields,
		signed.toString("base64url"),
	].join(".");
}

/** Signs the confirmation link token of one subscriber. */
export function signConfirmToken(
	keys: NewsletterTokenKeys | null,
	input: { now: Date; subscriberId: string }
): string {
	// Rounded up to the second: the link works for at least the full days,
	// so it never stops before its email stops counting against the cap.
	const expires = Math.ceil(
		(input.now.getTime() + CONFIRM_TOKEN_DAYS * MS_PER_DAY) / MS_PER_SECOND
	);
	if (!(Number.isSafeInteger(expires) && expires > 0)) {
		throw new NewsletterTokenError("A confirm token needs a valid time");
	}
	return build(keys, "confirm", [
		assertObjectId("subscriberId", input.subscriberId),
		NO_EXTRA,
		String(expires),
	]);
}

/**
 * Signs the unsubscribe and settings token of one subscriber. It never
 * expires. With a delivery it also says which email the reader left from.
 */
export function signManageToken(
	keys: NewsletterTokenKeys | null,
	input: { deliveryId?: string; subscriberId: string }
): string {
	return build(keys, "manage", [
		assertObjectId("subscriberId", input.subscriberId),
		input.deliveryId
			? assertObjectId("deliveryId", input.deliveryId)
			: NO_EXTRA,
		NO_EXPIRY,
	]);
}

/** Signs the open pixel token of one delivery. */
export function signOpenToken(
	keys: NewsletterTokenKeys | null,
	input: { deliveryId: string }
): string {
	return build(keys, "open", [
		assertObjectId("deliveryId", input.deliveryId),
		NO_EXTRA,
		NO_EXPIRY,
	]);
}

/** Signs the token of one link of one delivery. */
export function signClickToken(
	keys: NewsletterTokenKeys | null,
	input: { deliveryId: string; linkIndex: number }
): string {
	const index = input.linkIndex;
	if (!(Number.isInteger(index) && index >= 0 && index <= MAX_LINK_INDEX)) {
		throw new NewsletterTokenError("The link index is out of range");
	}
	return build(keys, "click", [
		assertObjectId("deliveryId", input.deliveryId),
		String(index),
		NO_EXPIRY,
	]);
}

/** The alert mails a member can leave from the mail itself. */
export type AlertTokenKind = "follow" | "job" | "reply";

/** The purpose of the token that turns off one kind of alert mail. */
export function alertTokenPurpose(
	kind: AlertTokenKind
): `alert-${AlertTokenKind}` {
	return `alert-${kind}`;
}

/** Signs the token that turns off one kind of alert mail for one member. */
export function signAlertToken(
	keys: NewsletterTokenKeys | null,
	input: { kind: AlertTokenKind; userId: string }
): string {
	return build(keys, alertTokenPurpose(input.kind), [
		assertObjectId("userId", input.userId),
		NO_EXTRA,
		NO_EXPIRY,
	]);
}

/** Signs the token that stops outreach mail to one outreach target. */
export function signOutreachToken(
	keys: NewsletterTokenKeys | null,
	input: { targetId: string }
): string {
	return build(keys, "outreach-opt-out", [
		assertObjectId("targetId", input.targetId),
		NO_EXTRA,
		NO_EXPIRY,
	]);
}

function signedBy(
	keys: NewsletterTokenKeys,
	purpose: NewsletterTokenPurpose,
	fields: Fields,
	given: Buffer
): boolean {
	// Every key is tried, so the time does not say which one matched.
	let valid = false;
	for (const secret of [keys.current, keys.previous]) {
		const usable = usableSecret(secret);
		if (!usable) {
			continue;
		}
		if (constantTimeEqual(signature(usable, purpose, fields), given)) {
			valid = true;
		}
	}
	return valid;
}

function fail(reason: NewsletterTokenFailure): NewsletterTokenResult {
	return { ok: false, reason };
}

/** The extra field as the purpose reads it, or null when it does not fit. */
function claimsOf(
	purpose: NewsletterTokenPurpose,
	id: string,
	extra: string,
	expiry: string
): NewsletterTokenClaims | null {
	const expiresAt =
		expiry === NO_EXPIRY ? null : new Date(Number(expiry) * MS_PER_SECOND);
	const base = { purpose, id, expiresAt, deliveryId: null, linkIndex: null };
	if (purpose === "click") {
		return LINK_INDEX_RE.test(extra) && expiresAt === null
			? { ...base, linkIndex: Number(extra) }
			: null;
	}
	if (purpose === "manage") {
		if (expiresAt !== null) {
			return null;
		}
		if (extra === NO_EXTRA) {
			return base;
		}
		return OBJECT_ID_RE.test(extra) ? { ...base, deliveryId: extra } : null;
	}
	if (extra !== NO_EXTRA) {
		return null;
	}
	// A confirm token always expires; an open or an alert token never does.
	return (purpose === "confirm") === (expiresAt !== null) ? base : null;
}

/**
 * Checks a token for one purpose at one time. The signature is checked
 * first, over the fields as they were sent, and nothing in the token is
 * believed before it holds. Then the purpose must be the expected one, the
 * fields must fit the purpose, and a token that expires must not have.
 */
export function verifyNewsletterToken(
	keys: NewsletterTokenKeys | null,
	token: unknown,
	expected: NewsletterTokenPurpose,
	now: Date
): NewsletterTokenResult {
	if (!(keys && usableSecret(keys.current))) {
		return fail("not_configured");
	}
	if (typeof token !== "string" || token.length > NEWSLETTER_TOKEN_MAX_LENGTH) {
		return fail("malformed");
	}
	const match = TOKEN_RE.exec(token);
	if (!match) {
		return fail("malformed");
	}
	const [, code, id, extra, expiry, encoded] = match as unknown as [
		string,
		string,
		string,
		string,
		string,
		string,
	];
	const purpose = purposeOfCode(code);
	if (!purpose) {
		return fail("malformed");
	}
	const given = Buffer.from(encoded, "base64url");
	// The last of 43 characters carries two spare bits, so four spellings
	// decode to the same signature. Only the one this file writes is taken:
	// one token per link, so it can be matched or listed exactly.
	if (given.toString("base64url") !== encoded) {
		return fail("malformed");
	}
	if (!signedBy(keys, purpose, [id, extra, expiry], given)) {
		return fail("bad_signature");
	}
	if (purpose !== expected) {
		return fail("wrong_purpose");
	}
	const claims = claimsOf(purpose, id, extra, expiry);
	if (!claims) {
		return fail("malformed");
	}
	if (claims.expiresAt && claims.expiresAt.getTime() <= now.getTime()) {
		return fail("expired");
	}
	return { ok: true, claims };
}
