import { afterAll, expect, mock, test } from "bun:test";

mock.module("@updatenight/env/server", () => ({ env: {} }));
const writes: unknown[] = [];
mock.module("@updatenight/db", () => ({
	Subscription: {
		// The handler reads the stored plan before it writes; reads are not
		// counted as billing writes.
		findOne: () => ({ lean: () => Promise.resolve(null) }),
		findOneAndUpdate: (...args: unknown[]) => {
			writes.push(args);
			return Promise.resolve(null);
		},
	},
}));
const { handleWebhook } = await import("./index");
const secret = "polar-raw-secret";
const date = "2026-10-08T00:00:00.000Z";
const customer = {
	id: "customer",
	created_at: date,
	modified_at: null,
	metadata: {},
	external_id: "owner",
	email: "owner@example.com",
	email_verified: true,
	name: null,
	billing_address: null,
	tax_id: null,
	organization_id: "org",
	deleted_at: null,
	avatar_url: "https://example.com/avatar",
};
const data = {
	id: "subscription",
	created_at: date,
	modified_at: null,
	amount: 2000,
	currency: "usd",
	recurring_interval: "month",
	status: "active",
	current_period_start: date,
	current_period_end: "2026-11-08T00:00:00.000Z",
	trial_start: null,
	trial_end: null,
	cancel_at_period_end: false,
	canceled_at: null,
	started_at: date,
	ends_at: null,
	ended_at: null,
	customer_id: "customer",
	product_id: "product",
	discount_id: null,
	checkout_id: null,
	customer_cancellation_reason: null,
	customer_cancellation_comment: null,
	metadata: {},
	customer,
	product: {
		id: "product",
		created_at: date,
		modified_at: null,
		trial_interval: null,
		trial_interval_count: null,
		name: "Pro",
		description: null,
		recurring_interval: "month",
		is_recurring: true,
		is_archived: false,
		organization_id: "org",
		metadata: { tier: "pro" },
		prices: [],
		benefits: [],
		medias: [],
		attached_custom_fields: [],
	},
	discount: null,
	prices: [],
	meters: [],
};
const body = JSON.stringify({
	type: "subscription.updated",
	timestamp: date,
	data,
});
async function request(
	raw = body,
	timestamp = String(Math.floor(Date.now() / 1000)),
	signed = true
) {
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	if (signed) {
		const key = await crypto.subtle.importKey(
			"raw",
			new TextEncoder().encode(secret),
			{ name: "HMAC", hash: "SHA-256" },
			false,
			["sign"]
		);
		const signature = Buffer.from(
			await crypto.subtle.sign(
				"HMAC",
				key,
				new TextEncoder().encode(`delivery.${timestamp}.${body}`)
			)
		).toString("base64");
		Object.assign(headers, {
			"webhook-id": "delivery",
			"webhook-timestamp": timestamp,
			"webhook-signature": `v1,${signature}`,
		});
	}
	return new Request("https://api.test/webhooks/polar", {
		method: "POST",
		headers,
		body: raw,
	});
}
test("webhooks fail closed before billing writes, while signed provider subscriptions retain owner and expiry", async () => {
	process.env.POLAR_WEBHOOK_SECRET = "";
	await expect(handleWebhook(await request())).rejects.toThrow("secret");
	process.env.POLAR_WEBHOOK_SECRET = secret;
	await expect(
		handleWebhook(await request(body, undefined, false))
	).rejects.toThrow();
	await expect(handleWebhook(await request(`${body} `))).rejects.toThrow();
	await expect(
		handleWebhook(
			await request(body, String(Math.floor(Date.now() / 1000) - 601))
		)
	).rejects.toThrow();
	expect(writes).toHaveLength(0);
	await handleWebhook(await request());
	expect(writes).toHaveLength(1);
	expect(writes[0]).toEqual([
		{ userId: "owner" },
		{
			userId: "owner",
			tier: "pro",
			status: "active",
			polarId: "subscription",
			currentPeriodEnd: new Date("2026-11-08T00:00:00.000Z"),
			// A recurring plan clears any earlier Project Pack expiry.
			expiresAt: null,
		},
		{ upsert: true },
	]);
});
afterAll(() => {
	process.env.POLAR_WEBHOOK_SECRET = undefined;
});
