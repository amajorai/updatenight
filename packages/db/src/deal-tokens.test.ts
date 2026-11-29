import { describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import {
	constantTimeEqual,
	DEAL_TOKEN_MAX_LENGTH,
	DealTokenError,
	type DealTokenKeys,
	dealTokenFingerprint,
	readDealTokenKeys,
	signDealFormToken,
	signUnsubscribeToken,
	verifyDealToken,
} from "./deal-tokens.ts";

const SECRET = "test-secret-0123456789-abcdefghij-KLMNOP";
const OTHER_SECRET = "other-secret-9876543210-zyxwvutsrq-ABCDEF";
const KEYS: DealTokenKeys = { current: SECRET };
const CONTACT = "aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER_CONTACT = "bbbbbbbbbbbbbbbbbbbbbbbb";
const CAMPAIGN = "cccccccccccccccccccccccc";
const OTHER_CAMPAIGN = "dddddddddddddddddddddddd";
const CAMPAIGN_END = new Date("2026-12-12T15:59:59.000Z");
const BEFORE_END = new Date("2026-12-01T00:00:00.000Z");
const FINGERPRINT_RE = /^[a-f0-9]{32}$/;
const BASE64URL_ALPHABET =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function formToken(keys: DealTokenKeys = KEYS): string {
	return signDealFormToken(keys, {
		contactId: CONTACT,
		campaignId: CAMPAIGN,
		expiresAt: CAMPAIGN_END,
	});
}

function unsubscribeToken(keys: DealTokenKeys = KEYS): string {
	return signUnsubscribeToken(keys, { contactId: CONTACT });
}

/** The token with one of its six dot-separated fields replaced. */
function withField(token: string, index: number, value: string): string {
	const fields = token.split(".");
	fields[index] = value;
	return fields.join(".");
}

/** A signature made with the real derivation, for fields no signer allows. */
function rawSignature(
	keyPurpose: string,
	fields: [purpose: string, contact: string, campaign: string, expiry: string]
): string {
	const key = createHmac("sha256", SECRET)
		.update(`updatenight-deals-token-key\nv1\n${keyPurpose}`)
		.digest();
	return createHmac("sha256", key)
		.update(["updatenight-deals-token", "v1", ...fields].join("\n"))
		.digest("base64url");
}

describe("form token", () => {
	it("verifies with its contact, campaign and expiry", () => {
		const result = verifyDealToken(KEYS, formToken(), "deal-form", BEFORE_END);
		expect(result).toEqual({
			ok: true,
			claims: {
				purpose: "deal-form",
				contactId: CONTACT,
				campaignId: CAMPAIGN,
				expiresAt: CAMPAIGN_END,
			},
		});
	});

	it("expires at the campaign end, to the second", () => {
		const token = formToken();
		const lastMoment = new Date(CAMPAIGN_END.getTime() - 1);
		expect(verifyDealToken(KEYS, token, "deal-form", lastMoment).ok).toBe(true);
		expect(verifyDealToken(KEYS, token, "deal-form", CAMPAIGN_END)).toEqual({
			ok: false,
			reason: "expired",
		});
		expect(
			verifyDealToken(
				KEYS,
				token,
				"deal-form",
				new Date("2027-01-01T00:00:00.000Z")
			)
		).toEqual({ ok: false, reason: "expired" });
	});

	it("refuses a time that is not a date instead of passing", () => {
		expect(
			verifyDealToken(KEYS, formToken(), "deal-form", new Date(Number.NaN))
		).toEqual({ ok: false, reason: "expired" });
	});

	it("cannot be moved to another contact, campaign or expiry", () => {
		const token = formToken();
		const later = String(Math.floor(CAMPAIGN_END.getTime() / 1000) + 86_400);
		for (const tampered of [
			withField(token, 2, OTHER_CONTACT),
			withField(token, 3, OTHER_CAMPAIGN),
			withField(token, 4, later),
		]) {
			expect(verifyDealToken(KEYS, tampered, "deal-form", BEFORE_END)).toEqual({
				ok: false,
				reason: "bad_signature",
			});
		}
	});

	it("is only valid for the campaign it was signed for", () => {
		const forOther = signDealFormToken(KEYS, {
			contactId: CONTACT,
			campaignId: OTHER_CAMPAIGN,
			expiresAt: CAMPAIGN_END,
		});
		const result = verifyDealToken(KEYS, forOther, "deal-form", BEFORE_END);
		expect(result.ok && result.claims.campaignId).toBe(OTHER_CAMPAIGN);
		// The signature of one campaign's token does not fit another campaign.
		const swapped = withField(forOther, 5, formToken().split(".")[5] ?? "");
		expect(verifyDealToken(KEYS, swapped, "deal-form", BEFORE_END)).toEqual({
			ok: false,
			reason: "bad_signature",
		});
	});

	it("needs an expiry and well-formed ids to be signed", () => {
		expect(() =>
			signDealFormToken(KEYS, {
				contactId: CONTACT,
				campaignId: CAMPAIGN,
				expiresAt: new Date(Number.NaN),
			})
		).toThrow(DealTokenError);
		expect(() =>
			signDealFormToken(KEYS, {
				contactId: "not-an-id",
				campaignId: CAMPAIGN,
				expiresAt: CAMPAIGN_END,
			})
		).toThrow(DealTokenError);
		expect(() =>
			signDealFormToken(KEYS, {
				contactId: CONTACT,
				campaignId: CAMPAIGN.toUpperCase(),
				expiresAt: CAMPAIGN_END,
			})
		).toThrow(DealTokenError);
	});
});

describe("unsubscribe token", () => {
	it("verifies for its contact and never expires", () => {
		const token = unsubscribeToken();
		for (const now of [BEFORE_END, new Date("2099-01-01T00:00:00.000Z")]) {
			expect(verifyDealToken(KEYS, token, "unsubscribe", now)).toEqual({
				ok: true,
				claims: {
					purpose: "unsubscribe",
					contactId: CONTACT,
					campaignId: null,
					expiresAt: null,
				},
			});
		}
	});

	it("cannot be moved to another contact", () => {
		const tampered = withField(unsubscribeToken(), 2, OTHER_CONTACT);
		expect(verifyDealToken(KEYS, tampered, "unsubscribe", BEFORE_END)).toEqual({
			ok: false,
			reason: "bad_signature",
		});
	});
});

describe("purpose binding", () => {
	it("a form token cannot unsubscribe and an unsubscribe token cannot open the form", () => {
		expect(
			verifyDealToken(KEYS, formToken(), "unsubscribe", BEFORE_END)
		).toEqual({ ok: false, reason: "wrong_purpose" });
		expect(
			verifyDealToken(KEYS, unsubscribeToken(), "deal-form", BEFORE_END)
		).toEqual({ ok: false, reason: "wrong_purpose" });
	});

	it("relabelling the purpose breaks the signature", () => {
		expect(
			verifyDealToken(
				KEYS,
				withField(formToken(), 1, "u"),
				"unsubscribe",
				BEFORE_END
			)
		).toEqual({ ok: false, reason: "bad_signature" });
		expect(
			verifyDealToken(
				KEYS,
				withField(unsubscribeToken(), 1, "f"),
				"deal-form",
				BEFORE_END
			)
		).toEqual({ ok: false, reason: "bad_signature" });
	});

	it("form fields signed with the unsubscribe key are refused", () => {
		// The same fields, signed with the key of the other purpose: the
		// per-purpose key keeps the two apart.
		const fields = formToken().split(".");
		const forged = rawSignature("unsubscribe", [
			"deal-form",
			fields[2] ?? "",
			fields[3] ?? "",
			fields[4] ?? "",
		]);
		expect(
			verifyDealToken(
				KEYS,
				withField(formToken(), 5, forged),
				"deal-form",
				BEFORE_END
			)
		).toEqual({ ok: false, reason: "bad_signature" });
	});
});

describe("signature and shape", () => {
	it("refuses a token signed with another secret", () => {
		const foreign = formToken({ current: OTHER_SECRET });
		expect(verifyDealToken(KEYS, foreign, "deal-form", BEFORE_END)).toEqual({
			ok: false,
			reason: "bad_signature",
		});
	});

	it("refuses every single-character change of the signature", () => {
		const token = formToken();
		const sig = token.split(".")[5] ?? "";
		expect(sig).toHaveLength(43);
		for (let i = 0; i < sig.length; i++) {
			const replacement = sig[i] === "A" ? "B" : "A";
			const changed = sig.slice(0, i) + replacement + sig.slice(i + 1);
			const result = verifyDealToken(
				KEYS,
				withField(token, 5, changed),
				"deal-form",
				BEFORE_END
			);
			expect(result.ok).toBe(false);
		}
	});

	it("accepts one spelling of a signature only", () => {
		const token = formToken();
		const sig = token.split(".")[5] ?? "";
		const last = BASE64URL_ALPHABET.indexOf(sig.at(-1) ?? "");
		// Same 32 bytes, other unused low bits in the last character.
		const alias = sig.slice(0, -1) + BASE64URL_ALPHABET[last + 1];
		expect(Buffer.from(alias, "base64url")).toEqual(
			Buffer.from(sig, "base64url")
		);
		expect(
			verifyDealToken(KEYS, withField(token, 5, alias), "deal-form", BEFORE_END)
		).toEqual({ ok: false, reason: "malformed" });
	});

	it("refuses anything that is not a well-formed token", () => {
		const token = formToken();
		const cases: unknown[] = [
			undefined,
			null,
			42,
			{},
			[token],
			"",
			"v1",
			token.slice(0, -1),
			`${token}A`,
			` ${token}`,
			`${token}\n`,
			token.replace("v1.", "v2."),
			withField(token, 1, "x"),
			withField(token, 2, CONTACT.toUpperCase()),
			withField(token, 2, `${CONTACT}0`),
			withField(token, 4, "0012"),
			withField(token, 4, "-1"),
			withField(token, 4, "1e9"),
			`${token}.extra`,
			"a".repeat(DEAL_TOKEN_MAX_LENGTH + 1),
		];
		for (const value of cases) {
			expect(verifyDealToken(KEYS, value, "deal-form", BEFORE_END)).toEqual({
				ok: false,
				reason: "malformed",
			});
		}
	});

	it("refuses a correctly signed token whose fields do not fit its purpose", () => {
		// Signed with the real keys: a form token without a campaign or an
		// expiry, and an unsubscribe token with a campaign.
		const expiry = String(Math.floor(CAMPAIGN_END.getTime() / 1000));
		const noCampaign = rawSignature("deal-form", [
			"deal-form",
			CONTACT,
			"0",
			expiry,
		]);
		const noExpiry = rawSignature("deal-form", [
			"deal-form",
			CONTACT,
			CAMPAIGN,
			"0",
		]);
		const withCampaign = rawSignature("unsubscribe", [
			"unsubscribe",
			CONTACT,
			CAMPAIGN,
			"0",
		]);
		expect(
			verifyDealToken(
				KEYS,
				`v1.f.${CONTACT}.0.${expiry}.${noCampaign}`,
				"deal-form",
				BEFORE_END
			)
		).toEqual({ ok: false, reason: "malformed" });
		expect(
			verifyDealToken(
				KEYS,
				`v1.f.${CONTACT}.${CAMPAIGN}.0.${noExpiry}`,
				"deal-form",
				BEFORE_END
			)
		).toEqual({ ok: false, reason: "malformed" });
		expect(
			verifyDealToken(
				KEYS,
				`v1.u.${CONTACT}.${CAMPAIGN}.0.${withCampaign}`,
				"unsubscribe",
				BEFORE_END
			)
		).toEqual({ ok: false, reason: "malformed" });
	});

	it("the helper signs like the module, so the cases above test real signatures", () => {
		const fields = formToken().split(".");
		expect(
			rawSignature("deal-form", [
				"deal-form",
				fields[2] ?? "",
				fields[3] ?? "",
				fields[4] ?? "",
			])
		).toBe(fields[5] ?? "");
	});
});

describe("keys", () => {
	it("fails closed without a secret", () => {
		expect(readDealTokenKeys({})).toBeNull();
		expect(readDealTokenKeys({ DEALS_TOKEN_SECRET: "   " })).toBeNull();
		expect(readDealTokenKeys({ DEALS_TOKEN_SECRET: "too-short" })).toBeNull();
		expect(verifyDealToken(null, formToken(), "deal-form", BEFORE_END)).toEqual(
			{ ok: false, reason: "not_configured" }
		);
		expect(
			verifyDealToken(
				{ current: "short" },
				formToken(),
				"deal-form",
				BEFORE_END
			)
		).toEqual({ ok: false, reason: "not_configured" });
		expect(() => signUnsubscribeToken(null, { contactId: CONTACT })).toThrow(
			DealTokenError
		);
		expect(() =>
			signUnsubscribeToken({ current: "short" }, { contactId: CONTACT })
		).toThrow(DealTokenError);
	});

	it("reads the current and the previous secret from the environment", () => {
		expect(readDealTokenKeys({ DEALS_TOKEN_SECRET: SECRET })).toEqual({
			current: SECRET,
		});
		expect(
			readDealTokenKeys({
				DEALS_TOKEN_SECRET: ` ${SECRET} `,
				DEALS_TOKEN_SECRET_PREVIOUS: OTHER_SECRET,
			})
		).toEqual({ current: SECRET, previous: OTHER_SECRET });
		// A previous secret that is too short is ignored, not used.
		expect(
			readDealTokenKeys({
				DEALS_TOKEN_SECRET: SECRET,
				DEALS_TOKEN_SECRET_PREVIOUS: "short",
			})
		).toEqual({ current: SECRET });
	});

	it("keeps links of the previous secret valid after a rotation", () => {
		const oldLink = unsubscribeToken({ current: OTHER_SECRET });
		const rotated: DealTokenKeys = { current: SECRET, previous: OTHER_SECRET };
		expect(
			verifyDealToken(rotated, oldLink, "unsubscribe", BEFORE_END).ok
		).toBe(true);
		// New links are signed with the current secret only.
		expect(unsubscribeToken(rotated)).toBe(unsubscribeToken(KEYS));
		expect(verifyDealToken(KEYS, oldLink, "unsubscribe", BEFORE_END)).toEqual({
			ok: false,
			reason: "bad_signature",
		});
	});

	it("never puts the secret in a token or an error", () => {
		expect(formToken()).not.toContain(SECRET);
		expect(unsubscribeToken()).not.toContain(SECRET);
		let message = "";
		try {
			signUnsubscribeToken(
				{ current: "short-secret-value" },
				{ contactId: CONTACT }
			);
		} catch (error) {
			message = error instanceof Error ? error.message : String(error);
		}
		expect(message).toContain("DEALS_TOKEN_SECRET");
		expect(message).not.toContain("short-secret-value");
	});
});

describe("helpers", () => {
	it("compares bytes and refuses other lengths", () => {
		const left = Buffer.from("same-bytes");
		expect(constantTimeEqual(left, Buffer.from("same-bytes"))).toBe(true);
		expect(constantTimeEqual(left, Buffer.from("same-bytez"))).toBe(false);
		expect(constantTimeEqual(left, Buffer.from("same"))).toBe(false);
		expect(constantTimeEqual(Buffer.alloc(0), left)).toBe(false);
	});

	it("names a token for rate limits without holding it", () => {
		const token = formToken();
		const name = dealTokenFingerprint(token);
		expect(name).toMatch(FINGERPRINT_RE);
		expect(dealTokenFingerprint(token)).toBe(name);
		expect(dealTokenFingerprint(unsubscribeToken())).not.toBe(name);
		expect(token).not.toContain(name);
	});
});
