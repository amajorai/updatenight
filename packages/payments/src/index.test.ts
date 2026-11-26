import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { createHmac } from "node:crypto";

const originalEnv = {
	betterAuthSecret: process.env.BETTER_AUTH_SECRET,
	betterAuthUrl: process.env.BETTER_AUTH_URL,
	databaseUrl: process.env.DATABASE_URL,
	polarAccessToken: process.env.POLAR_ACCESS_TOKEN,
	polarProduct: process.env.POLAR_PRODUCT_PROJECT_PACK,
	polarSuccessUrl: process.env.POLAR_SUCCESS_URL,
	skipValidation: process.env.SKIP_ENV_VALIDATION,
};

process.env.BETTER_AUTH_SECRET ??=
	"payments-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.DATABASE_URL ??=
	"mongodb://127.0.0.1:27017/updatenight-payment-tests";
process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
process.env.POLAR_SUCCESS_URL = "http://localhost:3001/success";
process.env.SKIP_ENV_VALIDATION = "1";

const checkoutCreate = mock(async (_input: Record<string, unknown>) => ({
	url: "https://checkout.example.test/project-pack",
}));
const subscriptionUpdate = mock(
	async (_filter: unknown, _update: unknown, _options: unknown) => ({})
);

class TestPolar {
	checkouts = { create: checkoutCreate };
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Subscription: { findOneAndUpdate: subscriptionUpdate },
}));

const payments = await import("./index.ts");

beforeEach(() => {
	checkoutCreate.mockClear();
	subscriptionUpdate.mockClear();
});

afterAll(() => {
	const restore = (key: string, value: string | undefined) => {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	};
	restore("BETTER_AUTH_SECRET", originalEnv.betterAuthSecret);
	restore("BETTER_AUTH_URL", originalEnv.betterAuthUrl);
	restore("DATABASE_URL", originalEnv.databaseUrl);
	restore("POLAR_ACCESS_TOKEN", originalEnv.polarAccessToken);
	restore("POLAR_PRODUCT_PROJECT_PACK", originalEnv.polarProduct);
	restore("POLAR_SUCCESS_URL", originalEnv.polarSuccessUrl);
	restore("SKIP_ENV_VALIDATION", originalEnv.skipValidation);
});

describe("Project Pack payments", () => {
	it("creates a one-time checkout tied to the signed-in account", async () => {
		const checkout = await payments.createProjectPackCheckout("user-1");

		expect(checkoutCreate).toHaveBeenCalledWith({
			externalCustomerId: "user-1",
			metadata: { type: "project-pack", userId: "user-1" },
			products: ["project-pack-product"],
			successUrl: "http://localhost:3001/success",
		});
		expect(checkout.url).toBe("https://checkout.example.test/project-pack");
	});

	it("grants a deterministic 30-day Pro entitlement after an order is paid", async () => {
		const paidAt = "2026-09-25T00:00:00.000Z";
		const request = new Request("http://localhost/api/billing/webhook", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				type: "order.paid",
				timestamp: paidAt,
				data: {
					created_at: "2026-09-24T00:00:00.000Z",
					customer: { external_id: "user-1" },
					id: "order-1",
					metadata: { type: "project-pack", userId: "user-1" },
					paid_at: paidAt,
				},
			}),
		});

		await payments.handleWebhook(request.clone());
		await payments.handleWebhook(request.clone());

		const entitlement = {
			userId: "user-1",
			tier: "pro",
			status: "active",
			polarId: "order-1",
			currentPeriodEnd: new Date("2026-10-25T00:00:00.000Z"),
			expiresAt: new Date("2026-10-25T00:00:00.000Z"),
		};
		expect(subscriptionUpdate).toHaveBeenCalledTimes(2);
		expect(subscriptionUpdate).toHaveBeenNthCalledWith(
			1,
			{ userId: "user-1" },
			entitlement,
			{ upsert: true }
		);
		expect(subscriptionUpdate).toHaveBeenNthCalledWith(
			2,
			{ userId: "user-1" },
			entitlement,
			{ upsert: true }
		);
	});

	it("uses the external customer ID on Polar subscription events", async () => {
		await payments.handleWebhook(
			new Request("http://localhost/api/billing/webhook", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					type: "subscription.created",
					data: {
						id: "subscription-1",
						status: "active",
						customer: { external_id: "user-2" },
						product: { metadata: { tier: "studio" } },
					},
				}),
			})
		);

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-2" },
			expect.objectContaining({ tier: "studio", status: "active" }),
			{ upsert: true }
		);
	});

	it("does not grant a pack before the order is paid", async () => {
		await payments.handleWebhook(
			new Request("http://localhost/api/billing/webhook", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					type: "order.created",
					data: {
						id: "order-1",
						metadata: { type: "project-pack", userId: "user-1" },
					},
				}),
			})
		);

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});
});

describe("Polar webhook verification", () => {
	it("accepts Standard Webhooks headers signed with the configured secret", () => {
		const secret = "TestSecret";
		const body = JSON.stringify({ type: "unknown.event" });
		const webhookId = "message-1";
		const timestamp = Math.floor(Date.now() / 1000).toString();
		const signature = createHmac("sha256", secret)
			.update(`${webhookId}.${timestamp}.${body}`)
			.digest("base64");
		const headers = {
			"webhook-id": webhookId,
			"webhook-timestamp": timestamp,
			"webhook-signature": `v1,${signature}`,
		};

		expect(() => payments.validatePolarWebhook(body, headers, secret)).toThrow(
			"Failed to parse event"
		);
	});

	it("rejects an invalid Standard Webhooks signature", () => {
		const body = JSON.stringify({ type: "unknown.event" });
		const headers = {
			"webhook-id": "message-1",
			"webhook-timestamp": Math.floor(Date.now() / 1000).toString(),
			"webhook-signature": "v1,invalid",
		};

		expect(() =>
			payments.validatePolarWebhook(body, headers, "TestSecret")
		).toThrow("No matching signature found");
	});
});
