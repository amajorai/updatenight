import {
	afterEach,
	describe,
	expect,
	it,
	setSystemTime,
	spyOn,
} from "bun:test";
import {
	type CookieDomainSettings,
	isRegistrableApex,
	legacyApexCookieClears,
	sessionCookieDomain,
} from "./cookie-domain";
import { createTrustedOrigins } from "./trusted-origins";

// The production setup: the auth server runs under the web app's host.
const prod: CookieDomainSettings = {
	BETTER_AUTH_URL: "https://api.app.updatenight.com",
	CORS_ORIGIN: "https://app.updatenight.com",
	NODE_ENV: "production",
};

const warn = spyOn(console, "warn").mockImplementation(() => undefined);
afterEach(() => warn.mockClear());

describe("isRegistrableApex", () => {
	it("flags apex domains and public suffixes", () => {
		for (const domain of [
			"com",
			"updatenight.com",
			"updatenight.test",
			"example.co.uk",
			"example.com.sg",
			"co.uk",
		]) {
			expect(isRegistrableApex(domain)).toBe(true);
		}
	});

	it("passes hosts under an apex", () => {
		for (const domain of [
			"app.updatenight.com",
			"api.app.updatenight.com",
			"app.example.co.uk",
			"app.example.io",
		]) {
			expect(isRegistrableApex(domain)).toBe(false);
		}
	});
});

describe("sessionCookieDomain", () => {
	it("scopes the cookie to the web app's host when the API runs under it", () => {
		expect(sessionCookieDomain(prod)).toBe("app.updatenight.com");
		expect(warn).not.toHaveBeenCalled();
	});

	it("never scopes the cookie to the apex: api. and app. siblings stay host-only", () => {
		expect(
			sessionCookieDomain({
				...prod,
				BETTER_AUTH_URL: "https://api.updatenight.com",
			})
		).toBe(null);
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it("never scopes the cookie to the apex when the web app is on it", () => {
		expect(
			sessionCookieDomain({
				BETTER_AUTH_URL: "https://api.updatenight.com",
				CORS_ORIGIN: "https://updatenight.com",
				NODE_ENV: "production",
			})
		).toBe(null);
		expect(
			sessionCookieDomain({
				BETTER_AUTH_URL: "https://api.example.co.uk",
				CORS_ORIGIN: "https://example.co.uk",
				NODE_ENV: "production",
			})
		).toBe(null);
	});

	it("never scopes the cookie to a parent that is neither host", () => {
		expect(
			sessionCookieDomain({
				BETTER_AUTH_URL: "https://api.un.example.com",
				CORS_ORIGIN: "https://app.un.example.com",
				NODE_ENV: "production",
			})
		).toBe(null);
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
				CORS_ORIGIN: "https://api.app.updatenight.com",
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
				...prod,
				AUTH_COOKIE_DOMAIN: "app.updatenight.com",
				NODE_ENV: "development",
			})
		).toBe("app.updatenight.com");
	});

	it("turns the shared cookie off with AUTH_COOKIE_DOMAIN=off", () => {
		expect(sessionCookieDomain({ ...prod, AUTH_COOKIE_DOMAIN: "off" })).toBe(
			null
		);
		expect(warn).not.toHaveBeenCalled();
	});

	it("refuses an AUTH_COOKIE_DOMAIN that is the apex, does not cover both hosts or is not a bare domain", () => {
		const values = [
			// The apex: covers Substack on updatenight.com and Resend on links.
			"updatenight.com",
			".updatenight.com",
			"*.updatenight.com",
			"https://updatenight.com",
			"updatenight.com:443",
			"UpdateNight.com",
			"evil.test",
			// The web app is not under the auth server's host.
			"api.app.updatenight.com",
			"com",
		];
		for (const value of values) {
			expect(sessionCookieDomain({ ...prod, AUTH_COOKIE_DOMAIN: value })).toBe(
				null
			);
		}
		expect(warn).toHaveBeenCalledTimes(values.length);
		// The warning never repeats the value.
		expect(String(warn.mock.calls[0]?.[0])).not.toContain("updatenight.com");
	});

	it("refuses the apex override with the old sibling hosts too", () => {
		expect(
			sessionCookieDomain({
				AUTH_COOKIE_DOMAIN: "updatenight.com",
				BETTER_AUTH_URL: "https://api.updatenight.com",
				CORS_ORIGIN: "https://app.updatenight.com",
				NODE_ENV: "production",
			})
		).toBe(null);
	});
});

describe("legacyApexCookieClears", () => {
	const live: CookieDomainSettings = {
		BETTER_AUTH_URL: "https://api.updatenight.com",
		CORS_ORIGIN: "https://app.updatenight.com",
		NODE_ENV: "production",
	};
	// After the switch: the web app on the apex, the auth server unchanged.
	const atApex: CookieDomainSettings = {
		...live,
		CORS_ORIGIN: "https://updatenight.com",
	};

	it("expires each auth cookie on the apex, once per name", () => {
		const clears = legacyApexCookieClears(
			live,
			"__Secure-better-auth.session_token=a; theme=dark; __Secure-better-auth.session_token=b; __Secure-better-auth.session_data=c"
		);
		expect(clears).toEqual([
			"__Secure-better-auth.session_token=; Domain=updatenight.com; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=None",
			"__Secure-better-auth.session_data=; Domain=updatenight.com; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=None",
		]);
	});

	it("uses the apex under a country code second level", () => {
		const clears = legacyApexCookieClears(
			{ ...live, CORS_ORIGIN: "https://app.example.co.uk" },
			"better-auth.session_token=a"
		);
		expect(clears[0]).toContain("Domain=example.co.uk;");
	});

	it("keeps clearing the apex copies while the web app is on app.updatenight.com", () => {
		const cookie =
			"__Secure-better-auth.session_token=a; __Secure-better-auth.session_data=b";
		const clears = legacyApexCookieClears(live, cookie);
		expect(clears).toHaveLength(2);
		for (const clear of clears) {
			expect(clear).toContain("; Domain=updatenight.com; ");
			expect(clear).toContain("; Max-Age=0; ");
		}
		// The setup with the auth server under the web app's host clears too.
		expect(legacyApexCookieClears(prod, cookie)).toEqual(clears);
	});

	it("sends no expiry that could delete the live cookie once the web app is on the apex", () => {
		const cookie =
			"__Secure-better-auth.session_token=a; __Secure-better-auth.session_data=b; better-auth.state=c";
		// The live session cookie is then host-only on updatenight.com, and an
		// expiry with Domain=updatenight.com names the same cookie (RFC 6265).
		expect(legacyApexCookieClears(atApex, cookie)).toEqual([]);
		expect(
			legacyApexCookieClears(
				{ ...atApex, CORS_ORIGIN: "https://updatenight.com/" },
				cookie
			)
		).toEqual([]);
		expect(
			legacyApexCookieClears(
				{
					BETTER_AUTH_URL: "https://api.example.co.uk",
					CORS_ORIGIN: "https://example.co.uk",
					NODE_ENV: "production",
				},
				"better-auth.session_token=a"
			)
		).toEqual([]);
	});

	it("sends no expiry when the auth server is on the apex", () => {
		expect(
			legacyApexCookieClears(
				{ ...live, BETTER_AUTH_URL: "https://updatenight.com" },
				"__Secure-better-auth.session_token=a"
			)
		).toEqual([]);
	});

	it("leaves other cookies, development and cookieless requests alone", () => {
		expect(legacyApexCookieClears(live, "theme=dark; sid=1")).toEqual([]);
		expect(legacyApexCookieClears(live, undefined)).toEqual([]);
		expect(
			legacyApexCookieClears(
				{ ...live, NODE_ENV: "development" },
				"better-auth.session_token=a"
			)
		).toEqual([]);
		expect(
			legacyApexCookieClears(
				{ ...live, CORS_ORIGIN: "http://127.0.0.1:3000" },
				"better-auth.session_token=a"
			)
		).toEqual([]);
	});
});

// Security condition C1: for 7 days after the switch the auth server still
// trusts the old address (old mailed links), whatever the cookie clean-up does.
describe("the switch settings and the old address (C1)", () => {
	const SWITCH = new Date("2026-12-13T12:30:00.000Z");
	const DAY = 24 * 60 * 60 * 1000;
	const OLD = "https://app.updatenight.com";
	const switchSettings = {
		BETTER_AUTH_URL: "https://api.updatenight.com",
		CORS_ORIGIN: "https://updatenight.com",
		LEGACY_WEB_ORIGIN_UNTIL: new Date(SWITCH.getTime() + 7 * DAY).toISOString(),
		NODE_ENV: "production",
	};
	const request = () =>
		new Request("https://api.updatenight.com/api/auth/verify-email");

	afterEach(() => setSystemTime());

	it("trusts the old address for exactly 7 days, and sends no apex expiry", () => {
		setSystemTime(SWITCH);
		const origins = createTrustedOrigins(switchSettings);
		expect(
			legacyApexCookieClears(
				switchSettings,
				"__Secure-better-auth.session_token=a"
			)
		).toEqual([]);

		expect(origins(request())).toEqual([
			"https://updatenight.com",
			"updatenight://",
			OLD,
		]);
		setSystemTime(new Date(SWITCH.getTime() + 7 * DAY - 1));
		expect(origins(request())).toContain(OLD);
		setSystemTime(new Date(SWITCH.getTime() + 7 * DAY));
		expect(origins(request())).toEqual([
			"https://updatenight.com",
			"updatenight://",
		]);
		expect(warn).not.toHaveBeenCalled();
	});
});
