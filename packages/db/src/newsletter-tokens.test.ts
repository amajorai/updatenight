import { describe, expect, it } from "bun:test";
import {
	alertTokenPurpose,
	CONFIRM_TOKEN_DAYS,
	NEWSLETTER_TOKEN_MAX_LENGTH,
	NewsletterTokenError,
	type NewsletterTokenKeys,
	readNewsletterTokenKeys,
	signAlertToken,
	signClickToken,
	signConfirmToken,
	signManageToken,
	signOpenToken,
	signOutreachToken,
	verifyNewsletterToken,
} from "./newsletter-tokens.ts";

const SECRET = "newsletter-token-test-secret-0123456789abcdef";
const OTHER_SECRET = "another-newsletter-secret-0123456789abcdefgh";
const KEYS: NewsletterTokenKeys = { current: SECRET };
const READER = "a00000000000000000000001";
const OTHER_READER = "a00000000000000000000002";
const DELIVERY = "d00000000000000000000001";
const NOW = new Date("2026-12-05T12:00:00.000Z");
const DAY = 86_400_000;
const BASE64URL =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** The same token with one field replaced. */
function withField(token: string, index: number, value: string): string {
	const parts = token.split(".");
	parts[index] = value;
	return parts.join(".");
}

describe("alert mail tokens", () => {
	const follow = signAlertToken(KEYS, { kind: "follow", userId: READER });
	const reply = signAlertToken(KEYS, { kind: "reply", userId: READER });
	const job = signAlertToken(KEYS, { kind: "job", userId: READER });
	const check = (token: string, kind: "follow" | "job" | "reply", at = NOW) =>
		verifyNewsletterToken(KEYS, token, alertTokenPurpose(kind), at);

	it("name the member and do not run out", () => {
		const years = new Date(NOW.getTime() + 3 * 365 * DAY);
		for (const verdict of [
			check(follow, "follow", years),
			check(reply, "reply", years),
			check(job, "job", years),
		]) {
			expect(verdict.ok && verdict.claims.id).toBe(READER);
		}
	});

	it("work for their own kind of mail only", () => {
		expect(check(follow, "reply").ok).toBe(false);
		expect(check(reply, "follow").ok).toBe(false);
		expect(check(job, "follow").ok).toBe(false);
		expect(check(reply, "job").ok).toBe(false);
		expect(verifyNewsletterToken(KEYS, follow, "manage", NOW).ok).toBe(false);
		const manage = signManageToken(KEYS, { subscriberId: READER });
		expect(check(manage, "follow").ok).toBe(false);
	});

	it("are refused for another member", () => {
		expect(check(withField(follow, 2, OTHER_READER), "follow").ok).toBe(false);
	});
});

describe("outreach opt-out tokens", () => {
	const TARGET = "b00000000000000000000001";
	const token = signOutreachToken(KEYS, { targetId: TARGET });

	it("name the target and do not run out", () => {
		const later = new Date(NOW.getTime() + 3 * 365 * DAY);
		const verdict = verifyNewsletterToken(
			KEYS,
			token,
			"outreach-opt-out",
			later
		);
		expect(verdict.ok && verdict.claims.id).toBe(TARGET);
	});

	it("work for outreach only, and for their own target only", () => {
		const check = (given: string) =>
			verifyNewsletterToken(KEYS, given, "outreach-opt-out", NOW).ok;
		expect(verifyNewsletterToken(KEYS, token, "manage", NOW).ok).toBe(false);
		expect(check(signManageToken(KEYS, { subscriberId: TARGET }))).toBe(false);
		expect(check(withField(token, 2, OTHER_READER))).toBe(false);
	});
});

describe("newsletter tokens", () => {
	it("reads keys only from a long enough secret", () => {
		expect(readNewsletterTokenKeys({})).toBeNull();
		expect(
			readNewsletterTokenKeys({ NEWSLETTER_TOKEN_SECRET: "short" })
		).toBeNull();
		expect(
			readNewsletterTokenKeys({ NEWSLETTER_TOKEN_SECRET: SECRET })
		).toEqual({
			current: SECRET,
		});
		expect(
			readNewsletterTokenKeys({
				NEWSLETTER_TOKEN_SECRET: SECRET,
				NEWSLETTER_TOKEN_SECRET_PREVIOUS: SECRET,
			})
		).toEqual({ current: SECRET });
	});

	it("signs nothing without keys and verifies nothing", () => {
		expect(() => signManageToken(null, { subscriberId: READER })).toThrow(
			NewsletterTokenError
		);
		const token = signManageToken(KEYS, { subscriberId: READER });
		expect(verifyNewsletterToken(null, token, "manage", NOW)).toEqual({
			ok: false,
			reason: "not_configured",
		});
	});

	it("verifies each purpose and gives its claims", () => {
		const manage = signManageToken(KEYS, {
			subscriberId: READER,
			deliveryId: DELIVERY,
		});
		const verdict = verifyNewsletterToken(KEYS, manage, "manage", NOW);
		expect(verdict.ok && verdict.claims).toMatchObject({
			id: READER,
			deliveryId: DELIVERY,
			expiresAt: null,
			linkIndex: null,
		});
		const click = signClickToken(KEYS, { deliveryId: DELIVERY, linkIndex: 7 });
		const clicked = verifyNewsletterToken(KEYS, click, "click", NOW);
		expect(clicked.ok && clicked.claims.linkIndex).toBe(7);
		const open = signOpenToken(KEYS, { deliveryId: DELIVERY });
		expect(verifyNewsletterToken(KEYS, open, "open", NOW).ok).toBe(true);
	});

	it("never lets a token of one purpose act as another", () => {
		const open = signOpenToken(KEYS, { deliveryId: READER });
		const click = signClickToken(KEYS, { deliveryId: READER, linkIndex: 0 });
		const confirm = signConfirmToken(KEYS, { now: NOW, subscriberId: READER });
		for (const token of [open, click, confirm]) {
			expect(verifyNewsletterToken(KEYS, token, "manage", NOW)).toEqual({
				ok: false,
				reason: "wrong_purpose",
			});
		}
		// Changing the purpose letter breaks the signature: each purpose has
		// its own key.
		expect(
			verifyNewsletterToken(KEYS, withField(open, 1, "m"), "manage", NOW)
		).toEqual({
			ok: false,
			reason: "bad_signature",
		});
	});

	it("refuses a token for another reader, link or delivery", () => {
		const manage = signManageToken(KEYS, { subscriberId: READER });
		expect(
			verifyNewsletterToken(
				KEYS,
				withField(manage, 2, OTHER_READER),
				"manage",
				NOW
			)
		).toEqual({ ok: false, reason: "bad_signature" });
		const click = signClickToken(KEYS, { deliveryId: DELIVERY, linkIndex: 1 });
		expect(
			verifyNewsletterToken(KEYS, withField(click, 3, "2"), "click", NOW)
		).toEqual({
			ok: false,
			reason: "bad_signature",
		});
	});

	it("expires a confirm token after its days and keeps manage tokens", () => {
		const confirm = signConfirmToken(KEYS, { now: NOW, subscriberId: READER });
		const later = new Date(NOW.getTime() + CONFIRM_TOKEN_DAYS * DAY + 1000);
		expect(verifyNewsletterToken(KEYS, confirm, "confirm", NOW).ok).toBe(true);
		expect(verifyNewsletterToken(KEYS, confirm, "confirm", later)).toEqual({
			ok: false,
			reason: "expired",
		});
		const manage = signManageToken(KEYS, { subscriberId: READER });
		const years = new Date(NOW.getTime() + 3650 * DAY);
		expect(verifyNewsletterToken(KEYS, manage, "manage", years).ok).toBe(true);
	});

	// The list sends a mailbox at most three confirmation emails in 30 days
	// (packages/scraper/src/newsletter/mailbox-limits.ts). A link that ran
	// out sooner would leave a full mailbox with no working link and no new
	// email until the window ends. The numbers are written out, not read
	// from the constant, so the test fails when somebody shortens the link.
	it("confirms on day 29 with the link of an email of day 1", () => {
		const confirm = signConfirmToken(KEYS, { now: NOW, subscriberId: READER });
		const day29 = new Date(NOW.getTime() + 28 * DAY);
		expect(verifyNewsletterToken(KEYS, confirm, "confirm", day29)).toEqual({
			ok: true,
			claims: {
				purpose: "confirm",
				id: READER,
				expiresAt: new Date(NOW.getTime() + 30 * DAY),
				deliveryId: null,
				linkIndex: null,
			},
		});
		expect(CONFIRM_TOKEN_DAYS).toBe(30);
	});

	it("works for every millisecond of its days, whenever it was signed", () => {
		// Signed 1 ms after a full second: the expiry is kept in seconds and
		// must round up, or the link would stop almost a second early.
		const signedAt = new Date(NOW.getTime() + 1);
		const confirm = signConfirmToken(KEYS, {
			now: signedAt,
			subscriberId: READER,
		});
		const lastMoment = new Date(signedAt.getTime() + 30 * DAY - 1);
		expect(verifyNewsletterToken(KEYS, confirm, "confirm", lastMoment).ok).toBe(
			true
		);
		const secondAfter = new Date(signedAt.getTime() + 30 * DAY + 1000);
		expect(
			verifyNewsletterToken(KEYS, confirm, "confirm", secondAfter)
		).toEqual({ ok: false, reason: "expired" });
	});

	it("keeps old links working through a rotation, and only then", () => {
		const old = signManageToken(
			{ current: OTHER_SECRET },
			{ subscriberId: READER }
		);
		expect(verifyNewsletterToken(KEYS, old, "manage", NOW).ok).toBe(false);
		expect(
			verifyNewsletterToken(
				{ current: SECRET, previous: OTHER_SECRET },
				old,
				"manage",
				NOW
			).ok
		).toBe(true);
	});

	it("takes only the canonical spelling of a signature", () => {
		const token = signOpenToken(KEYS, { deliveryId: DELIVERY });
		const signature = token.split(".").at(-1) ?? "";
		const last = signature.at(-1) ?? "A";
		// The last character holds two spare bits: flipping them keeps the
		// decoded bytes and must still be refused.
		const position = BASE64URL.indexOf(last);
		const spare = position % 4;
		const twin = BASE64URL[position - spare + ((spare + 1) % 4)] ?? last;
		expect(twin).not.toBe(last);
		const respelled = withField(token, 5, `${signature.slice(0, -1)}${twin}`);
		expect(Buffer.from(respelled.split(".")[5] ?? "", "base64url")).toEqual(
			Buffer.from(signature, "base64url")
		);
		expect(verifyNewsletterToken(KEYS, respelled, "open", NOW)).toEqual({
			ok: false,
			reason: "malformed",
		});
	});

	it("refuses damaged, oversized and non-string input", () => {
		const token = signManageToken(KEYS, { subscriberId: READER });
		for (const bad of [
			undefined,
			42,
			"",
			`${token}x`,
			token.toUpperCase(),
			"x".repeat(NEWSLETTER_TOKEN_MAX_LENGTH + 1),
			withField(token, 2, READER.toUpperCase()),
		]) {
			const verdict = verifyNewsletterToken(KEYS, bad, "manage", NOW);
			expect(verdict.ok).toBe(false);
		}
	});

	it("refuses ids and link indexes out of shape when signing", () => {
		expect(() => signManageToken(KEYS, { subscriberId: "nope" })).toThrow(
			NewsletterTokenError
		);
		expect(() =>
			signClickToken(KEYS, { deliveryId: DELIVERY, linkIndex: -1 })
		).toThrow(NewsletterTokenError);
		expect(() =>
			signClickToken(KEYS, { deliveryId: DELIVERY, linkIndex: 1000 })
		).toThrow(NewsletterTokenError);
	});
});
