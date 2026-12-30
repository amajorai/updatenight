import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	spyOn,
} from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

// The failure paths of the billing route that billing.test.ts does not
// reach: an event that passes the signature check and is then rejected by
// the payment layer, and a checkout that fails at the payment provider.

const originalWebhookSecret = process.env.POLAR_WEBHOOK_SECRET;

const PROVIDER_TEXT =
	'API error occurred: Status 401 Body {"error":"invalid_token","organization_id":"org_internal_123"}';

const handleWebhook = mock(async (_request: Request) => undefined);
const validatePolarWebhook = mock(
	(_body: string, _headers: Record<string, string>, _secret: string) =>
		undefined
);
const createCheckout = mock(
	async (_userId: string, _tier: string, _period: string) => ({
		url: "https://checkout.example.test/session-1",
	})
);
class CheckoutNotConfiguredError extends Error {}
class CheckoutNotAvailableError extends Error {}
const countLifetimeSubscriptions = mock(async () => 0);

mock.module("@updatenight/payments", () => ({
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	createCheckout,
	getSeasonalOffer: () => null,
	handleWebhook,
	validatePolarWebhook,
}));
mock.module("@updatenight/db", () => ({
	Subscription: {
		countDocuments: countLifetimeSubscriptions,
		findOne: () => ({ lean: async () => null }),
	},
}));
mock.module("../lib/quota.ts", () => ({
	getOrCreatePersonalOrg: async () => "personal-org-1",
	getQuotaUsage: async () => ({}),
	getUserTier: async () => "free",
}));

const { billing } = await import("./billing.ts");
const signedIn = new Hono<AppEnv>();
signedIn.use("*", async (c, next) => {
	c.set("user", { email: "ada@example.com", id: "user-1", role: "user" });
	await next();
});
signedIn.route("/", billing);

function checkout(body: unknown) {
	return signedIn.request("/checkout", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

beforeAll(() => {
	process.env.POLAR_WEBHOOK_SECRET = "test-webhook-secret";
});

beforeEach(() => {
	handleWebhook.mockClear();
	validatePolarWebhook.mockClear();
	createCheckout.mockClear();
	countLifetimeSubscriptions.mockClear();
});

afterAll(() => {
	if (originalWebhookSecret === undefined) {
		delete process.env.POLAR_WEBHOOK_SECRET;
	} else {
		process.env.POLAR_WEBHOOK_SECRET = originalWebhookSecret;
	}
});

describe("billing webhook that the payment layer rejects", () => {
	it("answers 400 without the reason, so Polar delivers the event again", async () => {
		handleWebhook.mockImplementationOnce(() =>
			Promise.reject(new Error("E11000 duplicate key in subscriptions"))
		);

		const response = await billing.request("/webhook", {
			method: "POST",
			headers: { "webhook-id": "message-1" },
			body: JSON.stringify({ type: "order.paid" }),
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: "Webhook rejected" });
		expect(handleWebhook).toHaveBeenCalledTimes(1);
	});

	it("leaves the kind of event and error in the log, and nothing about the buyer", async () => {
		const log = spyOn(console, "error").mockImplementation(() => undefined);
		try {
			handleWebhook.mockImplementationOnce(() =>
				Promise.reject(new TypeError("no plan for buyer@example.com"))
			);
			await billing.request("/webhook", {
				method: "POST",
				body: JSON.stringify({
					type: "order.paid",
					data: { customer: { email: "buyer@example.com" } },
				}),
			});
			expect(log.mock.calls).toEqual([
				["[billing] webhook failed: order.paid: TypeError"],
			]);

			handleWebhook.mockImplementationOnce(() => Promise.reject("stopped"));
			await billing.request("/webhook", { method: "POST", body: "no json" });
			expect(log.mock.calls[1]).toEqual([
				"[billing] webhook failed: unknown event: string",
			]);
		} finally {
			log.mockRestore();
		}
	});

	it("gives the payment layer the raw body and the signature headers it verified", async () => {
		const body = JSON.stringify({
			type: "order.paid",
			data: { id: "order-1" },
		});
		let forwarded: { body: string; signature: string | null } | undefined;
		handleWebhook.mockImplementationOnce(async (request: Request) => {
			forwarded = {
				body: await request.text(),
				signature: request.headers.get("webhook-signature"),
			};
		});

		const response = await billing.request("/webhook", {
			method: "POST",
			headers: { "webhook-signature": "v1,signature-of-the-raw-body" },
			body,
		});

		expect(response.status).toBe(200);
		expect(forwarded).toEqual({
			body,
			signature: "v1,signature-of-the-raw-body",
		});
		expect(validatePolarWebhook.mock.calls[0]?.[0]).toBe(body);
	});
});

describe("checkout that fails at the payment provider", () => {
	it("answers with an error and no checkout address", async () => {
		createCheckout.mockImplementationOnce(() =>
			Promise.reject(new Error("fetch failed"))
		);

		const response = await checkout({ tier: "pro" });
		const body = (await response.json()) as Record<string, unknown>;

		// The provider failed, not the request: trying again can help.
		expect(response.status).toBe(502);
		expect(body.url).toBeUndefined();
		expect(typeof body.error).toBe("string");
	});

	it("answers Checkout failed when what was thrown is not an error", async () => {
		createCheckout.mockImplementationOnce(() => Promise.reject("timeout"));

		const response = await checkout({ tier: "pro" });

		expect(response.status).toBe(502);
		expect(await response.json()).toEqual({ error: "Checkout failed" });
	});

	it("answers the same way when the seat count cannot be read", async () => {
		countLifetimeSubscriptions.mockImplementationOnce(() =>
			Promise.reject("database is down")
		);

		const response = await checkout({ tier: "lifetime" });

		expect(response.status).toBe(502);
		expect(await response.json()).toEqual({ error: "Checkout failed" });
		expect(createCheckout).not.toHaveBeenCalled();
	});

	// An error of the Polar SDK carries the status and the response body of the
	// provider.
	it("keeps the provider's error text out of the answer", async () => {
		createCheckout.mockImplementationOnce(() =>
			Promise.reject(new Error(PROVIDER_TEXT))
		);

		const response = await checkout({ tier: "pro" });
		const answer = await response.text();

		expect(answer).not.toContain("org_internal_123");
		expect(answer).not.toContain("invalid_token");
	});
});
