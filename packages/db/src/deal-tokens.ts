/**
 * Signed links for merchants: the no-login deal form and the unsubscribe
 * link of every invite. A token is the only key a merchant has, so every
 * request that carries one is checked here again: signature, purpose,
 * scope and expiry.
 *
 * Layout (all ASCII, nothing to decode before the signature is checked):
 *   v1.<purpose>.<contactId>.<campaignId or 0>.<expiry seconds or 0>.<signature>
 * - purpose "f": the deal form of one merchant contact for one campaign.
 *   It expires at the campaign end.
 * - purpose "u": unsubscribe of one merchant contact. It never expires,
 *   because an unsubscribe link must keep working.
 * The signature is HMAC-SHA256 over every other field. Each purpose signs
 * with its own key (derived from the server secret), so a form token can
 * never unsubscribe and an unsubscribe token can never open the form.
 *
 * This file reads no database and writes no log line. Callers must not log
 * a token or the secret either; use dealTokenFingerprint for rate limits.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const DEAL_TOKEN_PURPOSES = ["deal-form", "unsubscribe"] as const;
export type DealTokenPurpose = (typeof DEAL_TOKEN_PURPOSES)[number];

/** The env names of the signing secret and of the one it replaced. */
export const DEAL_TOKEN_SECRET_ENV = "DEALS_TOKEN_SECRET";
export const DEAL_TOKEN_PREVIOUS_SECRET_ENV = "DEALS_TOKEN_SECRET_PREVIOUS";

/** A shorter secret is refused: nothing is signed and nothing verifies. */
export const DEAL_TOKEN_MIN_SECRET_LENGTH = 32;
/** Longer input is refused before any work is done on it. */
export const DEAL_TOKEN_MAX_LENGTH = 160;

const VERSION = "v1";
const PURPOSE_CODES: Record<DealTokenPurpose, string> = {
	"deal-form": "f",
	unsubscribe: "u",
};
const NO_CAMPAIGN = "0";
const SIGNATURE_BYTES = 32;
const MS_PER_SECOND = 1000;
const FINGERPRINT_LENGTH = 32;

// Strict and canonical: lower-case ids, no leading zeros, a 43 character
// unpadded base64url signature (32 bytes).
const TOKEN_RE =
	/^v1\.([fu])\.([a-f0-9]{24})\.([a-f0-9]{24}|0)\.(0|[1-9]\d{0,11})\.([A-Za-z0-9_-]{43})$/;
const OBJECT_ID_RE = /^[a-f0-9]{24}$/;

export interface DealTokenKeys {
	/** Signs new tokens and verifies. */
	current: string;
	/** Only verifies, so links signed before a rotation keep working. */
	previous?: string;
}

export interface DealTokenClaims {
	/** Set for a form token; null for an unsubscribe token. */
	campaignId: string | null;
	contactId: string;
	/** Set for a form token; null for a token that never expires. */
	expiresAt: Date | null;
	purpose: DealTokenPurpose;
}

export type DealTokenFailure =
	| "not_configured"
	| "malformed"
	| "bad_signature"
	| "wrong_purpose"
	| "expired";

export type DealTokenResult =
	| { claims: DealTokenClaims; ok: true }
	| { ok: false; reason: DealTokenFailure };

/** Thrown when a token cannot be signed. The message never holds a secret. */
export class DealTokenError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DealTokenError";
	}
}

function usableSecret(value: string | undefined): string | undefined {
	const secret = value?.trim();
	return secret && secret.length >= DEAL_TOKEN_MIN_SECRET_LENGTH
		? secret
		: undefined;
}

/**
 * The signing keys from the environment, or null when the secret is
 * missing or too short. With null nothing is signed and every token is
 * refused: the routes fail closed.
 */
export function readDealTokenKeys(
	env: Record<string, string | undefined> = process.env
): DealTokenKeys | null {
	const current = usableSecret(env[DEAL_TOKEN_SECRET_ENV]);
	if (!current) {
		return null;
	}
	const previous = usableSecret(env[DEAL_TOKEN_PREVIOUS_SECRET_ENV]);
	return previous && previous !== current ? { current, previous } : { current };
}

function purposeOfCode(code: string): DealTokenPurpose | null {
	for (const purpose of DEAL_TOKEN_PURPOSES) {
		if (PURPOSE_CODES[purpose] === code) {
			return purpose;
		}
	}
	return null;
}

// One key per purpose, so a signature made for one purpose is worthless
// for the other even if the fields were the same.
function purposeKey(secret: string, purpose: DealTokenPurpose): Buffer {
	return createHmac("sha256", secret)
		.update(`updatenight-deals-token-key\n${VERSION}\n${purpose}`)
		.digest();
}

function signature(
	secret: string,
	purpose: DealTokenPurpose,
	contactId: string,
	campaignId: string,
	expiry: string
): Buffer {
	return createHmac("sha256", purposeKey(secret, purpose))
		.update(
			[
				"updatenight-deals-token",
				VERSION,
				purpose,
				contactId,
				campaignId,
				expiry,
			].join("\n")
		)
		.digest();
}

/** Compares two byte strings in constant time; false when lengths differ. */
export function constantTimeEqual(left: Buffer, right: Buffer): boolean {
	if (left.length !== right.length) {
		// Still do one comparison of the same size, so the answer takes as
		// long as a real one.
		timingSafeEqual(left, left);
		return false;
	}
	return timingSafeEqual(left, right);
}

function assertKeys(keys: DealTokenKeys | null): asserts keys is DealTokenKeys {
	if (!(keys && usableSecret(keys.current))) {
		throw new DealTokenError(
			`${DEAL_TOKEN_SECRET_ENV} is not set or is shorter than ${DEAL_TOKEN_MIN_SECRET_LENGTH} characters`
		);
	}
}

function assertObjectId(name: string, value: string): string {
	if (typeof value !== "string" || !OBJECT_ID_RE.test(value)) {
		throw new DealTokenError(`${name} is not a lower-case 24 character id`);
	}
	return value;
}

function build(
	secret: string,
	purpose: DealTokenPurpose,
	contactId: string,
	campaignId: string,
	expiry: string
): string {
	const signed = signature(secret, purpose, contactId, campaignId, expiry);
	return [
		VERSION,
		PURPOSE_CODES[purpose],
		contactId,
		campaignId,
		expiry,
		signed.toString("base64url"),
	].join(".");
}

export interface DealFormTokenInput {
	campaignId: string;
	contactId: string;
	/** The campaign end: the form closes with the campaign. */
	expiresAt: Date;
}

/** Signs the form link token of one merchant contact for one campaign. */
export function signDealFormToken(
	keys: DealTokenKeys | null,
	input: DealFormTokenInput
): string {
	assertKeys(keys);
	const time =
		input.expiresAt instanceof Date ? input.expiresAt.getTime() : Number.NaN;
	const seconds = Math.floor(time / MS_PER_SECOND);
	if (!(Number.isSafeInteger(seconds) && seconds > 0)) {
		throw new DealTokenError("A form token needs an expiry date");
	}
	return build(
		keys.current.trim(),
		"deal-form",
		assertObjectId("contactId", input.contactId),
		assertObjectId("campaignId", input.campaignId),
		String(seconds)
	);
}

/** Signs the unsubscribe token of one merchant contact. It never expires. */
export function signUnsubscribeToken(
	keys: DealTokenKeys | null,
	input: { contactId: string }
): string {
	assertKeys(keys);
	return build(
		keys.current.trim(),
		"unsubscribe",
		assertObjectId("contactId", input.contactId),
		NO_CAMPAIGN,
		"0"
	);
}

function signedBy(
	keys: DealTokenKeys,
	purpose: DealTokenPurpose,
	fields: [contactId: string, campaignId: string, expiry: string],
	given: Buffer
): boolean {
	// Every key is tried, so the time does not say which one matched.
	let valid = false;
	for (const secret of [keys.current, keys.previous]) {
		const usable = usableSecret(secret);
		if (!usable) {
			continue;
		}
		if (constantTimeEqual(signature(usable, purpose, ...fields), given)) {
			valid = true;
		}
	}
	return valid;
}

function fail(reason: DealTokenFailure): DealTokenResult {
	return { ok: false, reason };
}

/**
 * Checks a token for one purpose at one time. The signature is checked
 * first, over the fields as they were sent, and nothing in the token is
 * believed before it holds. Then the purpose must be the expected one, a
 * form token must name a campaign and must not be past its expiry, and an
 * unsubscribe token must carry neither.
 */
export function verifyDealToken(
	keys: DealTokenKeys | null,
	token: unknown,
	purpose: DealTokenPurpose,
	now: Date
): DealTokenResult {
	if (!(keys && usableSecret(keys.current))) {
		return fail("not_configured");
	}
	if (typeof token !== "string" || token.length > DEAL_TOKEN_MAX_LENGTH) {
		return fail("malformed");
	}
	const match = TOKEN_RE.exec(token);
	if (!match) {
		return fail("malformed");
	}
	const [, code = "", contactId = "", campaignId = "", expiry = "", sig = ""] =
		match;
	const statedPurpose = purposeOfCode(code);
	const given = Buffer.from(sig, "base64url");
	if (
		!statedPurpose ||
		given.length !== SIGNATURE_BYTES ||
		// One signature has one spelling: the unused bits of the last
		// character must be zero.
		given.toString("base64url") !== sig
	) {
		return fail("malformed");
	}
	if (!signedBy(keys, statedPurpose, [contactId, campaignId, expiry], given)) {
		return fail("bad_signature");
	}
	if (statedPurpose !== purpose) {
		return fail("wrong_purpose");
	}
	const seconds = Number(expiry);
	if (purpose === "unsubscribe") {
		if (campaignId !== NO_CAMPAIGN || seconds !== 0) {
			return fail("malformed");
		}
		return {
			ok: true,
			claims: { purpose, contactId, campaignId: null, expiresAt: null },
		};
	}
	if (campaignId === NO_CAMPAIGN || seconds <= 0) {
		return fail("malformed");
	}
	const expiresAt = new Date(seconds * MS_PER_SECOND);
	if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
		return fail("expired");
	}
	if (now.getTime() >= expiresAt.getTime()) {
		return fail("expired");
	}
	return { ok: true, claims: { purpose, contactId, campaignId, expiresAt } };
}

/**
 * A stable name for a token in rate limit keys, so the token itself is
 * never stored or logged. Not reversible.
 */
export function dealTokenFingerprint(token: string): string {
	return createHash("sha256")
		.update(`updatenight-deals-token-fingerprint\n${token}`)
		.digest("hex")
		.slice(0, FINGERPRINT_LENGTH);
}
