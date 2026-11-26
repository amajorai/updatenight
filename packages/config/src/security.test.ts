import { expect, test } from "bun:test";
import {
	apiMutationOrigins,
	configuredExtensionOrigins,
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
