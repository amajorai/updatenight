import { afterEach, describe, expect, it, spyOn } from "bun:test";
import {
	type CookieDomainSettings,
	sessionCookieDomain,
} from "./cookie-domain";

const prod: CookieDomainSettings = {
	BETTER_AUTH_URL: "https://api.updatenight.com",
	CORS_ORIGIN: "https://app.updatenight.com",
	NODE_ENV: "production",
};

const warn = spyOn(console, "warn").mockImplementation(() => undefined);
afterEach(() => warn.mockClear());

describe("sessionCookieDomain", () => {
	it("scopes the cookie to the domain the API and the web app share in production", () => {
		expect(sessionCookieDomain(prod)).toBe("updatenight.com");
	});

	it("covers a web app on the bare domain too", () => {
		expect(
			sessionCookieDomain({ ...prod, CORS_ORIGIN: "https://updatenight.com" })
		).toBe("updatenight.com");
	});

	it("keeps the cookie host-only in development and test", () => {
		expect(sessionCookieDomain({ ...prod, NODE_ENV: "development" })).toBe(
			null
		);
		expect(
			sessionCookieDomain({
				BETTER_AUTH_URL: "http://localhost:3000",
				CORS_ORIGIN: "http://localhost:3001",
				NODE_ENV: "production",
			})
		).toBe(null);
	});

	it("keeps the cookie host-only when the hosts share no domain", () => {
		expect(
			sessionCookieDomain({ ...prod, CORS_ORIGIN: "https://updatenight.app" })
		).toBe(null);
		expect(
			sessionCookieDomain({
				...prod,
				CORS_ORIGIN: "https://app.updatenight.com.evil.test",
			})
		).toBe(null);
		expect(
			sessionCookieDomain({
				...prod,
				CORS_ORIGIN: "https://evilupdatenight.com",
			})
		).toBe(null);
	});

	it("keeps the cookie host-only on one host or an IP address", () => {
		expect(
			sessionCookieDomain({
				...prod,
				CORS_ORIGIN: "https://api.updatenight.com",
			})
		).toBe(null);
		expect(
			sessionCookieDomain({
				BETTER_AUTH_URL: "https://10.0.0.1",
				CORS_ORIGIN: "https://10.0.0.2",
				NODE_ENV: "production",
			})
		).toBe(null);
	});

	it("takes a valid AUTH_COOKIE_DOMAIN in any environment", () => {
		expect(
			sessionCookieDomain({
				AUTH_COOKIE_DOMAIN: "updatenight.com",
				BETTER_AUTH_URL: "https://api.updatenight.com",
				CORS_ORIGIN: "https://app.updatenight.com",
				NODE_ENV: "development",
			})
		).toBe("updatenight.com");
	});

	it("turns the shared cookie off with AUTH_COOKIE_DOMAIN=off", () => {
		expect(sessionCookieDomain({ ...prod, AUTH_COOKIE_DOMAIN: "off" })).toBe(
			null
		);
		expect(warn).not.toHaveBeenCalled();
	});

	it("refuses an AUTH_COOKIE_DOMAIN that is not a bare domain over both hosts", () => {
		for (const value of [
			".updatenight.com",
			"*.updatenight.com",
			"https://updatenight.com",
			"updatenight.com:443",
			"UpdateNight.com",
			"evil.test",
			"app.updatenight.com",
			"com",
		]) {
			expect(sessionCookieDomain({ ...prod, AUTH_COOKIE_DOMAIN: value })).toBe(
				null
			);
		}
		expect(warn).toHaveBeenCalledTimes(8);
		// The warning never repeats the value.
		expect(String(warn.mock.calls[0]?.[0])).not.toContain(".updatenight.com");
	});
});
