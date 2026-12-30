/**
 * Unsubscribing from deal invites with the signed link of an email, mounted
 * by deals-owner.ts.
 */
import {
	readDealTokenKeys,
	verifyDealToken,
} from "@updatenight/db/deal-tokens";
import { Hono } from "hono";
import { maskEmail, siteHost } from "../lib/deal-form.ts";
import type { AppEnv } from "../types.ts";
import {
	type Ctx,
	jsonBody,
	NO_REFERRER,
	NO_STORE,
	type StoredContact,
} from "./deals-owner-access.ts";

const dealsUnsubscribe = new Hono<AppEnv>();

const INVALID_UNSUBSCRIBE = {
	error: "This unsubscribe link is not valid.",
	reason: "invalid",
} as const;

/** The token of an unsubscribe request: from the address, else the body. */
async function unsubscribeToken(c: Ctx): Promise<unknown> {
	const fromQuery = c.req.query("token");
	if (fromQuery) {
		return fromQuery;
	}
	if (c.req.method !== "POST") {
		return;
	}
	const type = c.req.header("content-type") ?? "";
	if (type.includes("application/json")) {
		return (await jsonBody(c))?.token;
	}
	if (
		type.includes("application/x-www-form-urlencoded") ||
		type.includes("multipart/form-data")
	) {
		const form = await c.req.parseBody().catch(() => null);
		return form?.token;
	}
	return;
}

function unsubscribeClaims(c: Ctx, token: unknown) {
	const verdict = verifyDealToken(
		readDealTokenKeys(),
		token,
		"unsubscribe",
		new Date()
	);
	c.header("Cache-Control", NO_STORE);
	c.header("Referrer-Policy", NO_REFERRER);
	if (verdict.ok) {
		return verdict.claims;
	}
	return verdict.reason === "not_configured"
		? c.json(
				{
					error: "Unsubscribing is not available right now.",
					reason: "unavailable",
				},
				503
			)
		: c.json(INVALID_UNSUBSCRIBE, 400);
}

// The confirm page reads this. A GET changes nothing: mail scanners open
// links, and only the POST below unsubscribes.
dealsUnsubscribe.get("/unsubscribe", async (c) => {
	const claims = unsubscribeClaims(c, await unsubscribeToken(c));
	if (claims instanceof Response) {
		return claims;
	}
	const { MerchantContact } = await import("@updatenight/db");
	const contact = (await MerchantContact.findById(claims.contactId)
		.select("merchantUrl merchantName email optedOut")
		.lean()) as StoredContact | null;
	if (!contact) {
		// Nothing is stored for this link any more, so nothing will be sent.
		return c.json({ optedOut: true, merchant: null, email: null });
	}
	return c.json({
		optedOut: contact.optedOut === true,
		merchant:
			contact.merchantName?.trim() || siteHost(contact.merchantUrl) || null,
		email: contact.email ? maskEmail(contact.email) : null,
	});
});

// Unsubscribes at once and for good. Takes the one-click POST of mail
// programs (List-Unsubscribe-Post, token in the address) and the button of
// the confirm page (token in the body). No rate limit: an unsubscribe must
// never be turned away, and each one is a single small write.
dealsUnsubscribe.post("/unsubscribe", async (c) => {
	const claims = unsubscribeClaims(c, await unsubscribeToken(c));
	if (claims instanceof Response) {
		return claims;
	}
	const { MerchantContact } = await import("@updatenight/db");
	// Only ever sets the flag; the time is that of the first unsubscribe.
	await MerchantContact.updateOne(
		{ _id: claims.contactId, optedOut: { $ne: true } },
		{ $set: { optedOut: true, optedOutAt: new Date() } }
	);
	return c.json({ ok: true, optedOut: true });
});

export { dealsUnsubscribe };
