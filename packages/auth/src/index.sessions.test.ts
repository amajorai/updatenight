import { describe, expect, it, setSystemTime } from "bun:test";
import {
	configure,
	createCheckout,
	HOUR,
	listCustomers,
	NOW,
	polarClientOptions,
	request,
} from "./index.fixtures.ts";

// Session cookies, trusted origins and the plan checkout of the auth server.
// The stubs are in index.fixtures.ts.

describe("session cookies and trusted origins", () => {
	it("sends cookies over TLS only and never to scripts in production", () => {
		const { auth } = configure({ NODE_ENV: "production" });

		expect(auth.advanced.defaultCookieAttributes).toEqual({
			httpOnly: true,
			sameSite: "none",
			secure: true,
		});
	});

	it("keeps cookies away from scripts in development too", () => {
		const { auth } = configure({ NODE_ENV: "development" });

		expect(auth.advanced.defaultCookieAttributes).toEqual({
			httpOnly: true,
			sameSite: "lax",
			secure: false,
		});
	});

	it("shares the session cookie with the web app's host when the API runs under it", () => {
		const { auth } = configure({
			BETTER_AUTH_URL: "https://api.app.updatenight.test",
			NODE_ENV: "production",
		});

		expect(auth.advanced.crossSubDomainCookies).toEqual({
			domain: "app.updatenight.test",
			enabled: true,
		});
	});

	it("never scopes the session cookie to the apex when the API and the web app are siblings", () => {
		// api.updatenight.test and app.updatenight.test share only the apex,
		// whose other hosts may be third parties.
		expect(
			configure({ NODE_ENV: "production" }).auth.advanced.crossSubDomainCookies
		).toBeUndefined();
		expect(
			configure({ AUTH_COOKIE_DOMAIN: "updatenight.test" }).auth.advanced
				.crossSubDomainCookies
		).toBeUndefined();
	});

	it("keeps the session cookie on the auth host in development and when turned off", () => {
		expect(
			configure({ NODE_ENV: "development" }).auth.advanced.crossSubDomainCookies
		).toBeUndefined();
		expect(
			configure({ AUTH_COOKIE_DOMAIN: "off" }).auth.advanced
				.crossSubDomainCookies
		).toBeUndefined();
	});

	it("trusts only the web origin, the app scheme and configured extensions in production", () => {
		process.env.CORS_EXTENSION_ORIGINS = [
			"chrome-extension://abcdefghijklmnopabcdefghijklmnop",
			"https://evil.example",
			"chrome-extension://too-short",
		].join(",");

		const { auth } = configure({ NODE_ENV: "production" });

		expect(auth.trustedOrigins(request())).toEqual([
			"https://app.updatenight.test",
			"updatenight://",
			"chrome-extension://abcdefghijklmnopabcdefghijklmnop",
		]);
	});

	it("trusts the old web address only while LEGACY_WEB_ORIGIN_UNTIL is ahead", () => {
		const { auth } = configure({
			LEGACY_WEB_ORIGIN_UNTIL: new Date(NOW.getTime() + HOUR).toISOString(),
		});

		expect(auth.trustedOrigins(request())).toEqual([
			"https://app.updatenight.test",
			"updatenight://",
			"https://app.updatenight.com",
		]);
		setSystemTime(new Date(NOW.getTime() + HOUR));
		expect(auth.trustedOrigins(request())).not.toContain(
			"https://app.updatenight.com"
		);
	});

	it("adds the Expo development origins in development only", () => {
		const development = configure({
			NODE_ENV: "development",
		}).auth.trustedOrigins(request());
		expect(development).toContain("exp://");
		expect(development).toContain("http://localhost:8081");

		for (const mode of ["production", "test"]) {
			const origins = configure({ NODE_ENV: mode }).auth.trustedOrigins(
				request()
			);

			expect(origins.filter((origin) => origin.startsWith("exp:"))).toEqual([]);
			expect(origins).not.toContain("http://localhost:8081");
		}
	});
});

describe("plan checkout of the auth server", () => {
	it("sells only the plans for sale, and only to signed-in users", () => {
		process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
		process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
		process.env.POLAR_PRODUCT_STUDIO = "studio-product";
		process.env.POLAR_PRODUCT_TEAM = "team-product";

		const { checkout } = configure();

		expect(checkout.authenticatedUsersOnly).toBe(true);
		expect(checkout.products).toEqual([
			{ productId: "pro-yearly-product", slug: "pro" },
			{ productId: "lifetime-product", slug: "lifetime" },
		]);
		expect(checkout.successUrl).toBe("https://app.updatenight.test/success");
	});

	// The plugin route sends the id of the signed-in account as
	// externalCustomerId. Polar may still put the order on an older customer
	// of the same email; the metadata names the account that paid.
	it("writes the signed-in account into the checkout metadata", async () => {
		const { checkoutClient: client } = configure();

		const checkout = await client.checkouts.create({
			externalCustomerId: "user-1",
			products: ["pro-yearly-product"],
		});

		expect(checkout.url).toBe("https://checkout.example.test/plan");
		expect(createCheckout).toHaveBeenCalledTimes(1);
		expect(createCheckout.mock.calls[0]?.[0]).toEqual({
			externalCustomerId: "user-1",
			products: ["pro-yearly-product"],
			metadata: { userId: "user-1" },
		});
	});

	it("drops metadata that came with the request, whatever it names", async () => {
		const { checkoutClient: client } = configure();

		for (const metadata of [
			{ userId: "someone-else" },
			{ type: "fast-track", toolRequestId: "x", userId: "someone-else" },
			{ type: "sponsorship", slot: "platinum" },
			{ referenceId: "someone-else" },
		]) {
			await client.checkouts.create({
				externalCustomerId: "user-1",
				products: ["pro-yearly-product"],
				metadata,
			});
		}

		expect(createCheckout).toHaveBeenCalledTimes(4);
		for (const [input] of createCheckout.mock.calls) {
			expect(input.metadata).toEqual({ userId: "user-1" });
		}
	});

	it("starts no checkout without a signed-in account", async () => {
		const { checkoutClient: client } = configure();

		for (const externalCustomerId of [undefined, null, ""]) {
			await expect(
				client.checkouts.create({
					externalCustomerId,
					products: ["pro-yearly-product"],
					metadata: { userId: "someone-else" },
				})
			).rejects.toThrow("A plan checkout needs a signed-in account.");
		}
		expect(createCheckout).not.toHaveBeenCalled();
	});

	it("leaves every other call of the Polar client as it is", async () => {
		const { checkoutClient: client } = configure();

		await client.customers.list({ email: "ada@example.com" });

		expect(listCustomers).toHaveBeenCalledWith({ email: "ada@example.com" });
	});

	// POLAR_SANDBOX picks the server here and in packages/payments alike, so
	// the portal, the plugin checkout and the customer link never talk to
	// another Polar than the billing routes and webhooks.
	it("picks the Polar server by POLAR_SANDBOX, not by NODE_ENV", () => {
		expect(polarClientOptions).toMatchObject([
			{ accessToken: "test-polar-token", server: "sandbox" },
		]);
	});
});
