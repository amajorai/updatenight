import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";
import { createHmac } from "node:crypto";

// The signature check of the Polar SDK is real here; only the database is a
// stub that records writes. The clock is frozen, so "too old" and "too new"
// are exact.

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
const { handleWebhook, validatePolarWebhook } = await import("./index.ts");

const originalSecret = process.env.POLAR_WEBHOOK_SECRET;
const secret = "polar-raw-secret";
const date = "2026-10-08T00:00:00.000Z";
const NOW = new Date("2026-10-08T00:01:00.000Z");
const nowSeconds = Math.floor(NOW.getTime() / 1000);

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

interface Delivery {
	/** The body that is sent; the signature is always made for `signed`. */
	sent?: string;
	signed?: string;
	signedId?: string;
	signWith?: string;
	timestamp?: number;
	unsigned?: boolean;
}

function signatureHeaders({
	signed = body,
	signedId = "delivery",
	signWith = secret,
	timestamp = nowSeconds,
}: Delivery = {}): Record<string, string> {
	const signature = createHmac("sha256", signWith)
		.update(`${signedId}.${timestamp}.${signed}`)
		.digest("base64");
	return {
		"webhook-id": "delivery",
		"webhook-timestamp": String(timestamp),
		"webhook-signature": `v1,${signature}`,
	};
}

function delivery(options: Delivery = {}) {
	return new Request("https://api.test/api/billing/webhook", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(options.unsigned ? {} : signatureHeaders(options)),
		},
		body: options.sent ?? options.signed ?? body,
	});
}

const proWrite = [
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
];

beforeEach(() => {
	setSystemTime(NOW);
	process.env.POLAR_WEBHOOK_SECRET = secret;
	writes.length = 0;
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
	if (originalSecret === undefined) {
		delete process.env.POLAR_WEBHOOK_SECRET;
	} else {
		process.env.POLAR_WEBHOOK_SECRET = originalSecret;
	}
});

describe("a Polar webhook request is refused before any billing write", () => {
	it("when no signing secret is configured, even with a signature", async () => {
		process.env.POLAR_WEBHOOK_SECRET = "";
		await expect(handleWebhook(delivery())).rejects.toThrow(
			"Polar webhook secret is not configured"
		);
		await expect(handleWebhook(delivery({ signWith: "" }))).rejects.toThrow(
			"Polar webhook secret is not configured"
		);

		delete process.env.POLAR_WEBHOOK_SECRET;
		await expect(handleWebhook(delivery())).rejects.toThrow(
			"Polar webhook secret is not configured"
		);

		expect(writes).toHaveLength(0);
	});

	it("when it carries no signature", async () => {
		await expect(handleWebhook(delivery({ unsigned: true }))).rejects.toThrow(
			"Missing required headers"
		);

		expect(writes).toHaveLength(0);
	});

	it("when it was signed with another secret", async () => {
		await expect(
			handleWebhook(delivery({ signWith: "another-secret" }))
		).rejects.toThrow("No matching signature found");

		expect(writes).toHaveLength(0);
	});

	it("when the body was changed after it was signed", async () => {
		const otherBuyer = body.replace(
			'"external_id":"owner"',
			'"external_id":"thief"'
		);
		expect(otherBuyer).not.toBe(body);

		await expect(handleWebhook(delivery({ sent: otherBuyer }))).rejects.toThrow(
			"No matching signature found"
		);
		await expect(handleWebhook(delivery({ sent: `${body} ` }))).rejects.toThrow(
			"No matching signature found"
		);

		expect(writes).toHaveLength(0);
	});

	it("when the signature belongs to another delivery id", async () => {
		await expect(
			handleWebhook(delivery({ signedId: "an-earlier-delivery" }))
		).rejects.toThrow("No matching signature found");

		expect(writes).toHaveLength(0);
	});

	it("when its timestamp is more than five minutes old or ahead", async () => {
		// The signature itself is valid for each of these timestamps.
		for (const timestamp of [nowSeconds - 601, nowSeconds - 301]) {
			await expect(handleWebhook(delivery({ timestamp }))).rejects.toThrow(
				"Message timestamp too old"
			);
		}
		await expect(
			handleWebhook(delivery({ timestamp: nowSeconds + 301 }))
		).rejects.toThrow("Message timestamp too new");

		expect(writes).toHaveLength(0);
	});

	it("when it is signed but is not an event Polar sends", async () => {
		for (const signed of [
			JSON.stringify({ type: "unknown.event", data }),
			JSON.stringify({ type: "subscription.updated", data: { id: "x" } }),
			"not json",
		]) {
			await expect(handleWebhook(delivery({ signed }))).rejects.toThrow();
		}

		expect(writes).toHaveLength(0);
	});
});

describe("a signed Polar webhook request", () => {
	it("gives the plan to the account of the signed customer until the period end", async () => {
		await handleWebhook(delivery());

		expect(writes).toEqual([proWrite]);
	});

	it("is still accepted a few minutes after it was signed", async () => {
		await handleWebhook(delivery({ timestamp: nowSeconds - 240 }));

		expect(writes).toEqual([proWrite]);
	});

	it("takes the buyer from the signed customer, not from the metadata", async () => {
		const signed = JSON.stringify({
			type: "subscription.updated",
			timestamp: date,
			data: { ...data, metadata: { userId: "someone-else" } },
		});

		await handleWebhook(delivery({ signed }));

		expect(writes).toEqual([proWrite]);
	});

	it("takes the buyer from the metadata when the signed customer has no external id", async () => {
		// Polar put the subscription on an older customer of the same email,
		// which no account is linked to. The checkout metadata names the
		// account that paid.
		const signed = JSON.stringify({
			type: "subscription.updated",
			timestamp: date,
			data: {
				...data,
				customer: { ...customer, external_id: null },
				metadata: { userId: "owner" },
			},
		});

		await handleWebhook(delivery({ signed }));

		expect(writes).toEqual([proWrite]);
	});

	it("ends the plan of a revoked subscription and keeps one that is canceled for its period end", async () => {
		const send = (type: string, status: string) =>
			handleWebhook(
				delivery({
					signed: JSON.stringify({
						type,
						timestamp: date,
						data: { ...data, status, cancel_at_period_end: true },
					}),
				})
			);

		await send("subscription.revoked", "canceled");
		expect(writes).toEqual([
			[{ userId: "owner", polarId: "subscription" }, { status: "canceled" }],
		]);

		writes.length = 0;
		await send("subscription.canceled", "active");
		expect(writes).toEqual([
			[
				expect.objectContaining({ userId: "owner", polarId: "subscription" }),
				{ currentPeriodEnd: new Date("2026-11-08T00:00:00.000Z") },
			],
		]);
	});

	it("writes the same row when Polar delivers the event again", async () => {
		await handleWebhook(delivery());
		await handleWebhook(delivery());

		expect(writes).toEqual([proWrite, proWrite]);
	});
});

// The billing route calls this check on the raw body before anything else.
describe("validatePolarWebhook", () => {
	it("passes a body that Polar signed with the configured secret", () => {
		expect(() =>
			validatePolarWebhook(body, signatureHeaders(), secret)
		).not.toThrow();
	});

	it("passes a signed event it cannot read, which then fails before any write", async () => {
		for (const signed of [
			JSON.stringify({ type: "unknown.event" }),
			JSON.stringify({
				type: "subscription.updated",
				timestamp: date,
				data: { ...data, status: "a-new-status" },
			}),
			"not json",
		]) {
			expect(() =>
				validatePolarWebhook(signed, signatureHeaders({ signed }), secret)
			).not.toThrow();
			await expect(handleWebhook(delivery({ signed }))).rejects.toThrow();
		}

		expect(writes).toHaveLength(0);
	});

	it("rejects an event it cannot read when the signature is wrong or missing", () => {
		const unknown = JSON.stringify({ type: "unknown.event" });

		expect(() =>
			validatePolarWebhook(unknown, signatureHeaders(), secret)
		).toThrow("No matching signature found");
		expect(() => validatePolarWebhook(unknown, {}, secret)).toThrow(
			"Missing required headers"
		);
	});

	it("rejects a signature that does not match", () => {
		const headers = {
			...signatureHeaders(),
			"webhook-signature": "v1,invalid",
		};

		expect(() => validatePolarWebhook(body, headers, secret)).toThrow(
			"No matching signature found"
		);
		expect(() =>
			validatePolarWebhook(body, signatureHeaders(), "another-secret")
		).toThrow("No matching signature found");
	});
});
