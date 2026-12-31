import { afterEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

// What a buyer can and cannot start at /checkout. The other billing routes are
// in billing.test.ts, a failing payment provider is in billing.errors.test.ts.

const createCheckout = mock(
	async (_userId: string, _tier: string, _period: string) => ({
		url: "https://checkout.example.test/session-1",
	})
);
class CheckoutNotConfiguredError extends Error {}
class CheckoutNotAvailableError extends Error {}
const countLifetimeSubscriptions = mock(async () => 123);
const DAY_MS = 86_400_000;
/** What the database holds for the buyer. Each test that sets it clears it. */
let storedPlan: Record<string, unknown> | null = null;

mock.module("@updatenight/payments", () => ({
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	createCheckout,
	getSeasonalOffer: () => null,
	handleWebhook: async () => undefined,
	validatePolarWebhook: () => undefined,
}));
mock.module("@updatenight/db", () => ({
	Subscription: {
		countDocuments: countLifetimeSubscriptions,
		findOne: () => ({ lean: async () => storedPlan }),
	},
}));
mock.module("../lib/quota.ts", () => ({
	getOrCreatePersonalOrg: async () => "personal-org-1",
	getQuotaUsage: async () => ({}),
	getUserTier: async () => "free",
}));

const { billing } = await import("./billing.ts");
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

describe("checkout of a plan the account already has", () => {
	const later = new Date(Date.now() + 10 * DAY_MS);
	const earlier = new Date(Date.now() - DAY_MS);

	function buy(tier: string) {
		createCheckout.mockClear();
		return authenticatedBillingApi.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tier }),
		});
	}

	afterEach(() => {
		storedPlan = null;
	});

	it("starts no second purchase of a plan that runs", async () => {
		const held = [
			["lifetime", { tier: "lifetime", status: "active" }],
			["pro", { tier: "lifetime", status: "active" }],
			["pro", { tier: "pro", status: "active", currentPeriodEnd: later }],
			["pro", { tier: "studio", status: "active", currentPeriodEnd: later }],
			["pro", { tier: "pro", status: "past_due", currentPeriodEnd: later }],
		] as const;
		for (const [tier, plan] of held) {
			storedPlan = plan;
			const response = await buy(tier);

			expect(response.status).toBe(409);
			expect(await response.json()).toEqual({
				error:
					"Your account already has a paid plan. You can manage it on your account page.",
				reason: "already_active",
			});
			expect(createCheckout).not.toHaveBeenCalled();
		}
	});

	it("still sells Lifetime to a member with Pro", async () => {
		storedPlan = { tier: "pro", status: "active", currentPeriodEnd: later };
		const response = await buy("lifetime");

		expect(response.status).toBe(200);
		expect(createCheckout).toHaveBeenCalledWith("user-1", "lifetime", "yearly");
	});

	it("sells Pro again after the old plan ended", async () => {
		const ended = [
			{ tier: "pro", status: "active", currentPeriodEnd: earlier },
			{ tier: "pro", status: "canceled", currentPeriodEnd: earlier },
		];
		for (const plan of ended) {
			storedPlan = plan;
			const response = await buy("pro");

			expect(response.status).toBe(200);
			expect(createCheckout).toHaveBeenCalledWith("user-1", "pro", "yearly");
		}
	});
});
