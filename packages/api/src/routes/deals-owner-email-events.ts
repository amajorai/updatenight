/**
 * Email provider webhook of the deal invites: bounces and complaints.
 * Mounted by deals-owner.ts.
 */
import { Hono } from "hono";
import {
	deliveryOf,
	EMAIL_WEBHOOK_SECRET_ENV,
	emailEventOf,
	isSignedDelivery,
} from "../lib/email-webhook.ts";
import type { AppEnv } from "../types.ts";

const dealsEmailEvents = new Hono<AppEnv>();

/** Statuses of an email that was handed to a provider. */
const DELIVERED_STATUSES = ["queued", "sent", "bounced", "complained"];

dealsEmailEvents.post("/email-events", async (c) => {
	const body = await c.req.text();
	const now = new Date();
	const signed = isSignedDelivery(
		deliveryOf(
			c.req.raw.headers,
			body,
			process.env[EMAIL_WEBHOOK_SECRET_ENV],
			now
		)
	);
	if (!signed) {
		// Fail closed, and the same answer for every reason.
		return c.json({ error: "Invalid signature" }, 400);
	}
	const event = emailEventOf(body);
	if (!event) {
		return c.json({ ok: true, applied: false });
	}
	const { MerchantContact, OutboundEmail } = await import("@updatenight/db");
	// Only an email this site handed to the provider: a dry-run or failed
	// row never becomes a bounce.
	const email = (await OutboundEmail.findOne({
		providerId: event.providerId,
		status: { $in: DELIVERED_STATUSES },
	})
		.select("merchantContactId status")
		.lean()) as { _id: unknown; merchantContactId: unknown } | null;
	if (!email) {
		return c.json({ ok: true, applied: false });
	}
	if (event.kind === "bounced") {
		// A complaint that came first stays a complaint.
		await OutboundEmail.updateOne(
			{ _id: email._id, status: { $ne: "complained" } },
			{ $set: { status: "bounced" } }
		);
		await MerchantContact.updateOne(
			{ _id: email.merchantContactId, bounced: { $ne: true } },
			{ $set: { bounced: true, bouncedAt: now } }
		);
		return c.json({ ok: true, applied: true });
	}
	await OutboundEmail.updateOne(
		{ _id: email._id },
		{ $set: { status: "complained" } }
	);
	await MerchantContact.updateOne(
		{ _id: email.merchantContactId },
		{ $set: { complained: true } }
	);
	// A complaint is the strongest unsubscribe there is.
	await MerchantContact.updateOne(
		{ _id: email.merchantContactId, optedOut: { $ne: true } },
		{ $set: { optedOut: true, optedOutAt: now } }
	);
	return c.json({ ok: true, applied: true });
});

export { dealsEmailEvents };
