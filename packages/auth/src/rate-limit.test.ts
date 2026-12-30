import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
	VISITOR_ADDRESS_SECRET_ENV,
} from "@updatenight/config/visitor-address";
import { getIP } from "better-auth/api";
import {
	clientIpOptions,
	rateLimitOptions,
	withVisitorAddress,
} from "./rate-limit";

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

describe("sign-in requests the web app passes on", () => {
	const WEB_SERVER = "192.0.2.10";
	const before = process.env[VISITOR_ADDRESS_SECRET_ENV];

	beforeEach(() => {
		process.env[VISITOR_ADDRESS_SECRET_ENV] =
			"rate-limit-test-value-of-32-letters-or-more";
	});
	afterEach(() => {
		if (before === undefined) {
			delete process.env[VISITOR_ADDRESS_SECRET_ENV];
		} else {
			process.env[VISITOR_ADDRESS_SECRET_ENV] = before;
		}
	});

	function signIn(headers: Record<string, string>) {
		return new Request("https://api.example.test/api/auth/sign-in/email", {
			body: "{}",
			headers: { "cf-connecting-ip": WEB_SERVER, ...headers },
			method: "POST",
		});
	}
	function passedOnFor(address: string) {
		const visitor = new Headers({ "cf-connecting-ip": address });
		return signIn({
			[VISITOR_ADDRESS_HEADER]: signVisitorAddress(visitor) ?? "",
		});
	}
	function countedFor(request: Request) {
		const { headers } = withVisitorAddress(request);
		return ipOf(Object.fromEntries(headers));
	}

	test("each visitor has their own limit, not that of the web server", () => {
		expect(countedFor(passedOnFor("203.0.113.7"))).toBe("203.0.113.7");
		expect(countedFor(passedOnFor("198.51.100.4"))).toBe("198.51.100.4");
	});

	test("a caller cannot name another address", () => {
		const named = "203.0.113.99";
		expect(countedFor(signIn({ "x-checked-visitor-address": named }))).toBe(
			WEB_SERVER
		);
		expect(
			countedFor(
				signIn({
					[VISITOR_ADDRESS_HEADER]: `${Math.floor(Date.now() / 1000)}.${"0".repeat(64)}.${named}`,
				})
			)
		).toBe(WEB_SERVER);
	});

	test("a name from outside does not replace the signed address", () => {
		const request = passedOnFor("203.0.113.7");
		request.headers.set("x-checked-visitor-address", "203.0.113.99");
		expect(countedFor(request)).toBe("203.0.113.7");
	});

	test("without the secret the request goes on as it came", () => {
		const request = passedOnFor("203.0.113.7");
		delete process.env[VISITOR_ADDRESS_SECRET_ENV];
		expect(withVisitorAddress(request)).toBe(request);
		expect(countedFor(request)).toBe(WEB_SERVER);
	});

	test("the body, the method and the address of the request stay", async () => {
		const passed = withVisitorAddress(passedOnFor("203.0.113.7"));
		expect(passed.method).toBe("POST");
		expect(new URL(passed.url).pathname).toBe("/api/auth/sign-in/email");
		expect(await passed.text()).toBe("{}");
	});
});
