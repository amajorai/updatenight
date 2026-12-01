import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { isPlanCheckoutPath, planCheckoutGuard } from "./plan-checkout.ts";

// Stands in for the auth handler: it records the body it was given.
const authHandler = mock(async (request: Request) =>
	Response.json({ received: await request.json() })
);

let lifetimeSeatsLeft = 500;

function api() {
	const app = new Hono<AppEnv>();
	app.use(
		"/auth/*",
		planCheckoutGuard({ lifetimeSeatsLeft: async () => lifetimeSeatsLeft })
	);
	app.on(["POST", "GET"], "/auth/*", (c) => authHandler(c.req.raw));
	return app;
}

function post(path: string, body: unknown): Response | Promise<Response> {
	return api().request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

beforeEach(() => {
	authHandler.mockClear();
	lifetimeSeatsLeft = 500;
});

describe("plan checkout guard on the auth checkout endpoint", () => {
	it("lets a plan that is for sale through with its body intact", async () => {
		for (const body of [
			{ slug: "pro" },
			{ slug: "lifetime" },
			{ slug: "pro", redirect: false },
		]) {
			const response = await post("/auth/checkout", body);

			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ received: body });
		}
	});

	it("stops selling Lifetime once the founding seats are gone, and still sells Pro", async () => {
		lifetimeSeatsLeft = 0;

		const lifetime = await post("/auth/checkout", { slug: "lifetime" });
		const pro = await post("/auth/checkout", { slug: "pro" });

		expect(lifetime.status).toBe(409);
		expect(await lifetime.json()).toEqual({
			error: "Founding Lifetime is sold out.",
			reason: "sold_out",
		});
		expect(pro.status).toBe(200);
		expect(authHandler).toHaveBeenCalledTimes(1);

		lifetimeSeatsLeft = 1;
		const lastSeat = await post("/auth/checkout", { slug: "lifetime" });
		expect(lastSeat.status).toBe(200);
	});

	it("refuses plans that are not for sale", async () => {
		for (const slug of ["studio", "team", "free", "project-pack", "PRO", ""]) {
			const response = await post("/auth/checkout", { slug });

			expect(response.status).toBe(400);
		}
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("refuses a product, discount, price or metadata chosen by the client", async () => {
		for (const extra of [
			{ products: ["any-product-of-the-organization"] },
			{ products: "studio-product" },
			{ discountId: "discount-of-my-choice" },
			{ allowDiscountCodes: true },
			{ metadata: { type: "project-pack", userId: "user-1" } },
			// The server writes the paying account into the metadata itself.
			{ metadata: { userId: "someone-else" } },
			{ metadata: { type: "fast-track", toolRequestId: "x" } },
			{ metadata: { type: "sponsorship", slot: "platinum" } },
			{ referenceId: "someone-else" },
			{ customFieldData: { tier: "lifetime" } },
			{ allowTrial: true },
			{ trialInterval: "year", trialIntervalCount: 1000 },
			{ successUrl: "https://evil.test/after-payment" },
			{ returnUrl: "https://evil.test" },
			{ embedOrigin: "https://evil.test" },
			{ tier: "lifetime" },
			{ priority: true },
		]) {
			const withSlug = await post("/auth/checkout", { slug: "pro", ...extra });
			const withoutSlug = await post("/auth/checkout", extra);

			expect(withSlug.status).toBe(400);
			expect(withoutSlug.status).toBe(400);
		}
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("refuses a body that is not a JSON object with a slug", async () => {
		for (const body of ["", "not json", "[]", "null", '"pro"', "{}"]) {
			const response = await post("/auth/checkout", body);

			expect(response.status).toBe(400);
		}
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("guards every spelling of the checkout path", async () => {
		for (const path of [
			"/auth/checkout/",
			"/auth//checkout",
			"/auth/Checkout",
			"/auth/CHECKOUT/",
			"/auth/check%6Fut",
			"/auth/checkout?slug=pro",
		]) {
			const response = await post(path, { products: ["studio-product"] });

			expect(response.status).toBe(400);
		}
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("leaves every other auth route alone", async () => {
		const signIn = await post("/auth/sign-in/email", {
			email: "builder@example.com",
			password: "secret",
			products: ["ignored-here"],
		});
		const portal = await post("/auth/customer/portal", {});

		expect(signIn.status).toBe(200);
		expect(portal.status).toBe(200);
		expect(authHandler).toHaveBeenCalledTimes(2);
	});
});

describe("checkout path detection", () => {
	it("matches the last path segment only", () => {
		expect(isPlanCheckoutPath("/auth/checkout")).toBe(true);
		expect(isPlanCheckoutPath("/api/auth/checkout/")).toBe(true);
		expect(isPlanCheckoutPath("/auth/checkout/success")).toBe(false);
		expect(isPlanCheckoutPath("/auth/customer/portal")).toBe(false);
		expect(isPlanCheckoutPath("/")).toBe(false);
		expect(isPlanCheckoutPath("/auth/%E0%A4%A")).toBe(false);
	});
});
