import { expect, test } from "bun:test";
import {
	apiMutationOrigins,
	configuredExtensionOrigins,
	LEGACY_WEB_ORIGIN,
	legacyWebOrigins,
	readLegacyWebOriginUntil,
	safeRedirect,
	trustedApiMutation,
	trustedMutation,
} from "./security";

test("redirects stay on the application origin", () => {
	for (const target of [
		"//attacker.test",
		"/\\attacker.test",
		"/\n/attacker.test",
		"https://attacker.test",
	]) {
		expect(safeRedirect(target)).toBe("/dashboard");
	}
	expect(safeRedirect("/library?tab=saved")).toBe("/library?tab=saved");
});
test("cookie writes require trusted origin without accepting arbitrary bearer headers", () => {
	const headers = new Headers({
		cookie: "session=x",
		authorization: "Bearer invalid",
	});
	expect(
		trustedMutation(headers, "https://api.example.test/action", [
			"https://web.example.test",
		])
	).toBe(false);
	headers.set("origin", "https://attacker.test");
	expect(
		trustedMutation(headers, "https://api.example.test/action", [
			"https://web.example.test",
		])
	).toBe(false);
	headers.set("origin", "https://web.example.test");
	expect(
		trustedMutation(headers, "https://api.example.test/action", [
			"https://web.example.test",
		])
	).toBe(true);
	expect(
		trustedMutation(
			new Headers({ authorization: "Bearer legitimate" }),
			"https://api.example.test/action",
			[]
		)
	).toBe(true);
});

test("extension trust requires complete explicitly configured browser origins", () => {
	const chrome = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
	const firefox = "moz-extension://12345678-1234-1234-1234-123456789abc";
	expect(configuredExtensionOrigins(undefined)).toEqual([]);
	expect(
		configuredExtensionOrigins(
			` ${chrome},${firefox},chrome-extension://,moz-extension://,${chrome}/evil,https://example.com`
		)
	).toEqual([chrome, firefox]);
	expect(
		configuredExtensionOrigins(
			"chrome-extension://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"
		)
	).toEqual([]);
});

const apiSettings = {
	BETTER_AUTH_URL: "https://api.updatenight.com/",
	CORS_EXTENSION_ORIGINS: "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
	CORS_ORIGIN: "https://app.updatenight.com",
};
// What Bun reports behind the TLS-terminating proxy: plain http.
const proxiedUrl = "http://api.updatenight.com/api/search";

function cookieRequest(origin?: string, extra: Record<string, string> = {}) {
	const headers = new Headers({ cookie: "session=x", ...extra });
	if (origin !== undefined) {
		headers.set("origin", origin);
	}
	return headers;
}

test("the API allow list holds exactly the configured origins", () => {
	expect(apiMutationOrigins(apiSettings)).toEqual([
		"https://app.updatenight.com",
		"https://api.updatenight.com",
		"chrome-extension://abcdefghijklmnopabcdefghijklmnop",
	]);
	expect(apiMutationOrigins({})).toEqual([]);
	expect(
		apiMutationOrigins({
			BETTER_AUTH_URL: "not a url",
			CORS_EXTENSION_ORIGINS: "https://evil.test,chrome-extension://short",
			CORS_ORIGIN: "javascript:alert(1)",
		})
	).toEqual([]);
});

test("the public https API origin is trusted behind a TLS proxy", () => {
	for (const origin of [
		"https://api.updatenight.com",
		"https://app.updatenight.com",
		"http://api.updatenight.com",
		"chrome-extension://abcdefghijklmnopabcdefghijklmnop",
	]) {
		expect(
			trustedApiMutation(cookieRequest(origin), proxiedUrl, apiSettings)
		).toBe(true);
	}
});

test("look-alike, opaque and missing origins stay refused on cookie mutations", () => {
	for (const origin of [
		"https://api.updatenight.com.evil.test",
		"https://evil.test/?https://api.updatenight.com",
		"https://evil.test/https://api.updatenight.com",
		"https://evil.test#https://api.updatenight.com",
		"https://api.updatenight.com@evil.test",
		"https://evilapi.updatenight.com",
		"https://updatenight.com",
		"https://api.updatenight.com:8443",
		"blob:https://api.updatenight.com/1b0f5a5e",
		"chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba",
		"chrome-extension://abcdefghijklmnopabcdefghijklmnop.evil.test",
		"moz-extension://12345678-1234-1234-1234-123456789abc",
		"null",
		"",
		"*",
	]) {
		expect(
			trustedApiMutation(cookieRequest(origin), proxiedUrl, apiSettings)
		).toBe(false);
	}
	expect(trustedApiMutation(cookieRequest(), proxiedUrl, apiSettings)).toBe(
		false
	);
});

test("client-supplied forwarding headers never widen the allow list", () => {
	const forwarded = {
		forwarded: "proto=https;host=evil.test",
		host: "evil.test",
		"x-forwarded-host": "evil.test",
		"x-forwarded-proto": "https",
	};
	expect(
		trustedApiMutation(
			cookieRequest("https://evil.test", forwarded),
			proxiedUrl,
			apiSettings
		)
	).toBe(false);
	// Without BETTER_AUTH_URL the https origin is not inferred from headers.
	expect(
		trustedApiMutation(
			cookieRequest("https://api.updatenight.com", {
				"x-forwarded-proto": "https",
			}),
			proxiedUrl,
			{ CORS_ORIGIN: "https://app.updatenight.com" }
		)
	).toBe(false);
});

test("an empty allow list entry never matches", () => {
	expect(
		trustedMutation(cookieRequest("https://evil.test"), proxiedUrl, [""])
	).toBe(false);
});

// The old web address after the move to updatenight.com. READ_AT is when the
// server reads LEGACY_WEB_ORIGIN_UNTIL; the switch is assumed at READ_AT.
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const READ_AT = Date.parse("2026-12-08T04:00:00.000Z");
const SEVEN_DAYS_ON = "2026-12-15T04:00:00Z";

test("the old web address is exactly https://app.updatenight.com", () => {
	expect(LEGACY_WEB_ORIGIN).toBe("https://app.updatenight.com");
});

test("an unset window trusts nothing and warns about nothing", () => {
	for (const value of [undefined, "", "   "]) {
		const window = readLegacyWebOriginUntil(value, READ_AT);
		expect(window).toEqual({ until: null, warning: null });
		expect(legacyWebOrigins(window.until, READ_AT)).toEqual([]);
	}
});

test("a window that has passed trusts nothing, quietly", () => {
	const window = readLegacyWebOriginUntil("2026-12-01T00:00:00Z", READ_AT);
	expect(window.warning).toBeNull();
	expect(legacyWebOrigins(window.until, READ_AT)).toEqual([]);
	expect(legacyWebOrigins(window.until, READ_AT + DAY)).toEqual([]);
});

test("a window within 7 days trusts the old address until it ends, then never again", () => {
	const window = readLegacyWebOriginUntil(SEVEN_DAYS_ON, READ_AT);
	expect(window).toEqual({ until: READ_AT + 7 * DAY, warning: null });
	expect(legacyWebOrigins(window.until, READ_AT)).toEqual([LEGACY_WEB_ORIGIN]);
	expect(legacyWebOrigins(window.until, READ_AT + 7 * DAY - 1)).toEqual([
		LEGACY_WEB_ORIGIN,
	]);
	expect(legacyWebOrigins(window.until, READ_AT + 7 * DAY)).toEqual([]);
	expect(legacyWebOrigins(window.until, READ_AT + 30 * DAY)).toEqual([]);
});

test("the zone, seconds and a fraction of the setting are honoured", () => {
	const at = (value: string) => readLegacyWebOriginUntil(value, READ_AT).until;
	const end = READ_AT + 7 * DAY;
	expect(at("2026-12-15T12:00:00+08:00")).toBe(end);
	expect(at("2026-12-14T23:00:00-05:00")).toBe(end);
	expect(at("2026-12-15T04:00Z")).toBe(end);
	expect(at("2026-12-15T04:00:00.000Z")).toBe(end);
	expect(at("2026-12-15T04:00:00.5Z")).toBe(end + 500);
	// A leap day is a real day; 29 February of 2027 is not.
	expect(
		readLegacyWebOriginUntil(
			"2028-02-29T00:00:00Z",
			Date.parse("2028-02-25T00:00:00.000Z")
		).until
	).toBe(Date.parse("2028-02-29T00:00:00.000Z"));
});

test("a window more than 8 days ahead is refused with a warning", () => {
	const eightDays = new Date(READ_AT + 8 * DAY).toISOString();
	expect(readLegacyWebOriginUntil(eightDays, READ_AT).until).toBe(
		READ_AT + 8 * DAY
	);
	for (const value of [
		new Date(READ_AT + 8 * DAY + 1000).toISOString(),
		"2026-12-31T00:00:00Z",
		"9999-12-31T23:59:59Z",
	]) {
		const window = readLegacyWebOriginUntil(value, READ_AT);
		expect(window.until).toBeNull();
		expect(window.warning).toBe(
			"LEGACY_WEB_ORIGIN_UNTIL is more than 8 days ahead, so https://app.updatenight.com is not trusted"
		);
		expect(legacyWebOrigins(window.until, READ_AT)).toEqual([]);
	}
});

const INVALID_WINDOWS = [
	"tomorrow",
	"2026-12-15",
	"2026-12-15T04:00:00",
	"2026-12-15 04:00:00Z",
	"2026-12-15T04:00:00z",
	"2026-02-30T00:00:00Z",
	"2027-02-29T00:00:00Z",
	"2026-13-01T00:00:00Z",
	"2026-12-00T00:00:00Z",
	"2026-12-15T24:00:00Z",
	"2026-12-15T04:60:00Z",
	"2026-12-15T04:00:60Z",
	"2026-12-15T04:00:00+24:00",
	"2026-12-15T04:00:00+0800",
	"2026-12-15T04:00:00.1234Z",
	"0026-12-15T04:00:00Z",
	"1765771200000",
	"Tue, 15 Dec 2026 04:00:00 GMT",
	"https://evil.test",
	"2026-12-15T04:00:00Z https://evil.test",
	"https://evil.test#2026-12-15T04:00:00Z",
];

test("a setting that is not an ISO 8601 date and time with a zone is refused with a warning that does not repeat it", () => {
	for (const value of INVALID_WINDOWS) {
		const window = readLegacyWebOriginUntil(value, READ_AT);
		expect(window.until).toBeNull();
		expect(window.warning).toBe(
			"LEGACY_WEB_ORIGIN_UNTIL is not an ISO 8601 date and time with a zone (such as 2026-12-15T16:00:00Z), so https://app.updatenight.com is not trusted"
		);
		expect(legacyWebOrigins(window.until, READ_AT)).toEqual([]);
	}
});

test("only the exact old address can ever come out, whatever the setting says", () => {
	const values = [
		undefined,
		SEVEN_DAYS_ON,
		"2026-12-01T00:00:00Z",
		"2026-12-31T00:00:00Z",
		...INVALID_WINDOWS,
	];
	const times = [READ_AT - DAY, READ_AT, READ_AT + 3 * DAY, READ_AT + 10 * DAY];
	for (const value of values) {
		const { until } = readLegacyWebOriginUntil(value, READ_AT);
		for (const now of times) {
			const origins = legacyWebOrigins(until, now);
			expect(
				origins.length === 0 ||
					(origins.length === 1 && origins[0] === "https://app.updatenight.com")
			).toBe(true);
		}
	}
});
