import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

// A test database on the test port, never the dev database on 27017.
process.env.DATABASE_URL =
	"mongodb://127.0.0.1:27018/updatenight-billing-route-tests";
process.env.BETTER_AUTH_SECRET ??=
	"billing-route-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";

const originalWebhookSecret = process.env.POLAR_WEBHOOK_SECRET;
const handleWebhook = mock(async (_request: Request) => undefined);
const expectedWebhookHeaders = {
	"webhook-id": "message-1",
	"webhook-timestamp": "1780000000",
	"webhook-signature": "valid-signature",
};
const validatePolarWebhook = mock(
	(_body: string, headers: Record<string, string>, secret: string) => {
		if (
			secret !== "test-webhook-secret" ||
			headers["webhook-id"] !== expectedWebhookHeaders["webhook-id"] ||
			headers["webhook-timestamp"] !==
				expectedWebhookHeaders["webhook-timestamp"] ||
			headers["webhook-signature"] !==
				expectedWebhookHeaders["webhook-signature"]
		) {
			throw new Error("Invalid Polar webhook signature");
		}
	}
);
const createCheckout = mock(
	async (_userId: string, _tier: string, _period: string) => ({
		url: "https://checkout.example.test/session-1",
	})
);
class CheckoutNotConfiguredError extends Error {}
class CheckoutNotAvailableError extends Error {}
let currentSubscription: Record<string, unknown> | null = null;
const findSubscription = mock(() => ({
	lean: async () => currentSubscription,
}));
const countLifetimeSubscriptions = mock(async () => 123);
const getOrCreatePersonalOrg = mock(
	async (_userId: string, _name: string | null, _email: string) =>
		"personal-org-1"
);
const getUserTier = mock(async (_userId: string) => "free");
const accountUsage = {
	chatCostWeight: 2,
	chatWindowHours: 24,
	chatWindowLimit: 5,
	chatWindowResetAt: null,
	chatWindowUsed: 2,
	searchCostWeight: 1,
	searchWindowHours: 24,
	searchWindowLimit: 3,
	searchWindowResetAt: null,
	searchWindowUsed: 1,
};
const getQuotaUsage = mock(
	async (_orgId: string, _tier: string) => accountUsage
);
const seasonalOffer = {
	code: "BF30",
	name: "Black Friday",
	percentOff: 30,
	startsAt: "2026-11-26T10:00:00.000Z",
	endsAt: "2026-11-30T12:00:00.000Z",
	lastDay: "2026-11-29",
	lifetime: true,
	firstMonth: true,
};
const MAX_AGE = /max-age=(\d+)/;
const getSeasonalOffer = mock((): typeof seasonalOffer | null => null);
mock.module("@updatenight/payments", () => ({
	handleWebhook,
	createCheckout,
	getSeasonalOffer,
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	validatePolarWebhook,
}));
mock.module("@updatenight/db", () => ({
	Subscription: {
		countDocuments: countLifetimeSubscriptions,
		findOne: findSubscription,
	},
}));
mock.module("../lib/quota.ts", () => ({
	getOrCreatePersonalOrg,
	getQuotaUsage,
	getUserTier,
}));

const { billing, dealCacheSeconds } = await import("./billing.ts");
const authenticatedBillingApi = new Hono<AppEnv>();
authenticatedBillingApi.use("*", async (c, next) => {
	c.set("user", {
		email: "builder@example.com",
		id: "user-1",
		name: "Example Builder",
		role: "user",
	});
	await next();
});
authenticatedBillingApi.route("/", billing);

beforeAll(() => {
	process.env.POLAR_WEBHOOK_SECRET = "test-webhook-secret";
});

afterAll(() => {
	if (originalWebhookSecret === undefined) {
		delete process.env.POLAR_WEBHOOK_SECRET;
	} else {
		process.env.POLAR_WEBHOOK_SECRET = originalWebhookSecret;
	}
});

describe("billing webhook signature", () => {
	it("rejects requests without a signature before invoking the payment handler", async () => {
		handleWebhook.mockClear();
		validatePolarWebhook.mockClear();
		const body = JSON.stringify({ type: "subscription.updated" });
		const response = await billing.request("/webhook", {
			method: "POST",
			body,
		});

		expect(response.status).toBe(400);
		expect(validatePolarWebhook).toHaveBeenCalled();
		expect(handleWebhook).not.toHaveBeenCalled();
	});

	it("rejects requests when the signing secret is not configured", async () => {
		handleWebhook.mockClear();
		validatePolarWebhook.mockClear();
		delete process.env.POLAR_WEBHOOK_SECRET;
		const response = await billing.request("/webhook", {
			method: "POST",
			headers: expectedWebhookHeaders,
			body: "{}",
		});
		process.env.POLAR_WEBHOOK_SECRET = "test-webhook-secret";

		expect(response.status).toBe(400);
		expect(validatePolarWebhook).not.toHaveBeenCalled();
		expect(handleWebhook).not.toHaveBeenCalled();
	});

	it("rejects signatures the Polar verifier does not accept", async () => {
		handleWebhook.mockClear();
		validatePolarWebhook.mockClear();
		const response = await billing.request("/webhook", {
			method: "POST",
			headers: {
				...expectedWebhookHeaders,
				"webhook-signature": "invalid-signature",
			},
			body: "{}",
		});

		expect(response.status).toBe(400);
		expect(handleWebhook).not.toHaveBeenCalled();
	});

	it("forwards the original payload only after a matching signature", async () => {
		handleWebhook.mockClear();
		validatePolarWebhook.mockClear();
		const body = JSON.stringify({ type: "subscription.updated" });
		const response = await billing.request("/webhook", {
			method: "POST",
			headers: expectedWebhookHeaders,
			body,
		});

		expect(response.status).toBe(200);
		expect(validatePolarWebhook).toHaveBeenCalledWith(
			body,
			expect.objectContaining(expectedWebhookHeaders),
			"test-webhook-secret"
		);
		expect(handleWebhook).toHaveBeenCalledTimes(1);
		expect(await response.json()).toEqual({ ok: true });
	});
});

describe("public lifetime availability", () => {
	it("returns the actual active lifetime count without a session", async () => {
		countLifetimeSubscriptions.mockResolvedValueOnce(123);
		const response = await billing.request("/lifetime");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			count: 123,
			limit: 500,
			remaining: 377,
		});
		expect(countLifetimeSubscriptions).toHaveBeenCalledWith({
			tier: "lifetime",
			status: "active",
		});
	});
});

describe("seasonal deal", () => {
	it("tells signed-out visitors that no deal runs", async () => {
		getSeasonalOffer.mockImplementationOnce(() => null);

		const response = await billing.request("/deal");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ deal: null });
	});

	it("returns the running deal without sign-in and lets it be cached", async () => {
		const running = {
			...seasonalOffer,
			endsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
		};
		getSeasonalOffer.mockImplementationOnce(() => running);

		const response = await billing.request("/deal");

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
		expect(await response.json()).toEqual({ deal: running });
	});

	it("is not cached past the end of the deal", async () => {
		const endingSoon = {
			...seasonalOffer,
			endsAt: new Date(Date.now() + 90 * 1000).toISOString(),
		};
		getSeasonalOffer.mockImplementationOnce(() => endingSoon);

		const response = await billing.request("/deal");
		const maxAge = Number(
			response.headers.get("Cache-Control")?.match(MAX_AGE)?.[1]
		);

		expect(maxAge).toBeGreaterThan(80);
		expect(maxAge).toBeLessThanOrEqual(90);
	});

	it("caps the cache time before, at and after the end", () => {
		const end = Date.parse(seasonalOffer.endsAt);
		expect(dealCacheSeconds(seasonalOffer, end - 3_600_000)).toBe(300);
		expect(dealCacheSeconds(seasonalOffer, end - 42_000)).toBe(42);
		expect(dealCacheSeconds(seasonalOffer, end)).toBe(0);
		expect(dealCacheSeconds(seasonalOffer, end + 1000)).toBe(0);
		expect(dealCacheSeconds({ endsAt: "soon" }, end)).toBe(0);
		expect(dealCacheSeconds(null, end)).toBe(300);
	});

	it("does not let a buyer pick a discount at checkout", async () => {
		createCheckout.mockClear();

		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				tier: "lifetime",
				discountId: "discount-of-my-choice",
				code: "FREE100",
			}),
		});

		expect(response.status).toBe(200);
		expect(createCheckout).toHaveBeenCalledWith("user-1", "lifetime", "yearly");
	});
});

describe("subscription checkout", () => {
	it("creates checkout for the selected tier and billing period", async () => {
		createCheckout.mockClear();
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "pro", period: "monthly" }),
		});

		expect(response.status).toBe(200);
		expect(createCheckout).toHaveBeenCalledWith("user-1", "pro", "monthly");
		expect(await response.json()).toEqual({
			url: "https://checkout.example.test/session-1",
		});
	});

	it("checks out for the account of the session, never for one the request names", async () => {
		createCheckout.mockClear();
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				tier: "pro",
				userId: "someone-else",
				externalCustomerId: "someone-else",
				metadata: { userId: "someone-else" },
			}),
		});

		expect(response.status).toBe(200);
		expect(createCheckout).toHaveBeenCalledTimes(1);
		expect(createCheckout).toHaveBeenCalledWith("user-1", "pro", "yearly");
	});

	it("defaults an omitted billing period to yearly", async () => {
		createCheckout.mockClear();
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "pro" }),
		});

		expect(response.status).toBe(200);
		expect(createCheckout).toHaveBeenCalledWith("user-1", "pro", "yearly");
	});

	it("rejects unsupported checkout tiers before calling Polar", async () => {
		createCheckout.mockClear();
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "free", period: "yearly" }),
		});

		expect(response.status).toBe(400);
		expect(createCheckout).not.toHaveBeenCalled();
	});

	it("rejects monthly billing for the one-time Lifetime plan", async () => {
		createCheckout.mockClear();
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "lifetime", period: "monthly" }),
		});

		expect(response.status).toBe(400);
		expect(createCheckout).not.toHaveBeenCalled();
	});

	it("sells only Pro and Lifetime: every other plan is refused before Polar", async () => {
		createCheckout.mockClear();
		for (const tier of [
			"studio",
			"team",
			"free",
			"project-pack",
			"enterprise",
			"PRO",
			"",
		]) {
			const response = await authenticatedBillingApi.request("/checkout", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ tier, period: "yearly" }),
			});

			expect(response.status).toBe(400);
		}
		expect(createCheckout).not.toHaveBeenCalled();
	});

	it("has no Project Pack checkout route any more", async () => {
		createCheckout.mockClear();
		const response = await authenticatedBillingApi.request(
			"/project-pack/checkout",
			{ method: "POST" }
		);

		expect(response.status).toBe(404);
		expect(createCheckout).not.toHaveBeenCalled();
	});

	it("needs a signed-in user", async () => {
		createCheckout.mockClear();
		const response = await billing.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "pro" }),
		});

		expect(response.status).toBe(401);
		expect(createCheckout).not.toHaveBeenCalled();
	});

	it("answers 503 not configured when the product id is missing", async () => {
		createCheckout.mockClear();
		createCheckout.mockImplementationOnce(() =>
			Promise.reject(new CheckoutNotConfiguredError("POLAR_PRODUCT_PRO"))
		);
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "pro" }),
		});
		const body = (await response.json()) as Record<string, unknown>;

		expect(response.status).toBe(503);
		expect(body).toEqual({
			error: "Checkout is not configured for this plan.",
			reason: "not_configured",
		});
		// The answer names no setting.
		expect(JSON.stringify(body)).not.toContain("POLAR");
	});

	it("refuses a plan the payment layer does not sell", async () => {
		createCheckout.mockClear();
		createCheckout.mockImplementationOnce(() =>
			Promise.reject(
				new CheckoutNotAvailableError("This plan is not for sale.")
			)
		);
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "pro" }),
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: "This plan is not for sale.",
		});
	});

	it("stops selling Lifetime once the founding seats are gone", async () => {
		createCheckout.mockClear();
		countLifetimeSubscriptions.mockResolvedValueOnce(500);
		const soldOut = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "lifetime" }),
		});

		expect(soldOut.status).toBe(409);
		expect(await soldOut.json()).toEqual({
			error: "Founding Lifetime is sold out.",
			reason: "sold_out",
		});
		expect(createCheckout).not.toHaveBeenCalled();

		countLifetimeSubscriptions.mockResolvedValueOnce(499);
		const lastSeat = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier: "lifetime" }),
		});

		expect(lastSeat.status).toBe(200);
		expect(createCheckout).toHaveBeenCalledWith("user-1", "lifetime", "yearly");
	});

	it("never reads a product id, price or tier flag from the request", async () => {
		createCheckout.mockClear();
		const response = await authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				tier: "pro",
				period: "monthly",
				productId: "studio-product",
				products: ["studio-product"],
				price: 1,
				amount: 1,
				userId: "someone-else",
				metadata: { type: "project-pack" },
			}),
		});

		expect(response.status).toBe(200);
		expect(createCheckout).toHaveBeenCalledTimes(1);
		expect(createCheckout).toHaveBeenCalledWith("user-1", "pro", "monthly");
	});
});

describe("subscription status", () => {
	it("returns free access when an active subscription has expired", async () => {
		currentSubscription = {
			tier: "pro",
			status: "active",
			expiresAt: new Date(Date.now() - 1000),
		};

		const response = await authenticatedBillingApi.request("/subscription");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ tier: "free", status: "expired" });
	});

	it("preserves a subscription whose expiry is still in the future", async () => {
		const expiresAt = new Date(Date.now() + 60_000);
		currentSubscription = {
			tier: "pro",
			status: "active",
			expiresAt,
		};

		const response = await authenticatedBillingApi.request("/subscription");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			tier: "pro",
			status: "active",
			expiresAt: expiresAt.toISOString(),
		});
	});
});

describe("subscription status with a plan name that is not known", () => {
	it("reports the free plan", async () => {
		currentSubscription = { tier: "enterprise", status: "active" };

		const response = await authenticatedBillingApi.request("/subscription");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ tier: "free", status: "active" });
	});
});

describe("account quota usage", () => {
	it("returns the signed-in user's usage under their current plan", async () => {
		getOrCreatePersonalOrg.mockClear();
		getQuotaUsage.mockClear();
		getUserTier.mockClear();
		getUserTier.mockResolvedValueOnce("pro");
		getQuotaUsage.mockResolvedValueOnce(accountUsage);

		const response = await authenticatedBillingApi.request("/usage");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(accountUsage);
		expect(getOrCreatePersonalOrg).toHaveBeenCalledWith(
			"user-1",
			"Example Builder",
			"builder@example.com"
		);
		expect(getUserTier).toHaveBeenCalledWith("user-1");
		expect(getQuotaUsage).toHaveBeenCalledWith("personal-org-1", "pro");
	});
});
