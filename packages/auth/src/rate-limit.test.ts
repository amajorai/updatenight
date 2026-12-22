import { describe, expect, test } from "bun:test";
import { getIP } from "better-auth/api";
import { clientIpOptions, rateLimitOptions } from "./rate-limit";

function ipOf(
	headers: Record<string, string>,
	ipAddress: { ipAddressHeaders?: string[] } = clientIpOptions
) {
	return getIP(new Headers(headers), { advanced: { ipAddress } });
}

// What the API sees behind Cloudflare, the proxy and the web app's rewrite.
const proxied = {
	"cf-connecting-ip": "203.0.113.7",
	"x-forwarded-for": "203.0.113.7, 172.70.1.2, 10.0.1.5",
};

describe("auth rate limit keys", () => {
	test("the default reads no address behind the proxies", () => {
		// No address: null in production (one shared bucket), 127.0.0.1 in
		// tests. Either way not the visitor.
		expect(ipOf(proxied, {})).not.toBe("203.0.113.7");
	});

	test("each visitor gets their own key from CF-Connecting-IP", () => {
		expect(ipOf(proxied)).toBe("203.0.113.7");
		expect(ipOf({ ...proxied, "cf-connecting-ip": "198.51.100.4" })).toBe(
			"198.51.100.4"
		);
	});

	test("a single-hop X-Forwarded-For still works without Cloudflare", () => {
		expect(ipOf({ "x-forwarded-for": "198.51.100.9" })).toBe("198.51.100.9");
	});

	test("the session read is not limited", () => {
		expect(rateLimitOptions.customRules["/get-session"]).toBe(false);
	});

	test("a visitor gets three verification emails in ten minutes", () => {
		expect(rateLimitOptions.customRules["/send-verification-email"]).toEqual({
			max: 3,
			window: 600,
		});
	});
});
