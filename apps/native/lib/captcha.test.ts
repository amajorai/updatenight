import { describe, expect, it } from "bun:test";
import {
	CAPTCHA_HEADER,
	captchaFetchOptions,
	parseTurnstileMessage,
	TURNSTILE_PAGE_URL,
	turnstileHtml,
	turnstileSiteKey,
} from "./captcha";

describe("Turnstile switch", () => {
	it("is off without a site key", () => {
		expect(turnstileSiteKey(undefined)).toBeUndefined();
		expect(turnstileSiteKey("   ")).toBeUndefined();
		expect(turnstileSiteKey(" 0xKEY ")).toBe("0xKEY");
	});

	it("sends the token only when there is one", () => {
		expect(captchaFetchOptions(null)).toEqual({});
		expect(captchaFetchOptions("tok")).toEqual({
			headers: { [CAPTCHA_HEADER]: "tok" },
		});
		expect(CAPTCHA_HEADER).toBe("x-captcha-response");
	});

	it("runs the widget under a hostname the auth server accepts", () => {
		expect(new URL(TURNSTILE_PAGE_URL).hostname).toBe("updatenight.com");
	});
});

describe("Turnstile page", () => {
	it("renders one widget with the site key and theme", () => {
		const html = turnstileHtml("0xKEY", "dark");
		expect(html).toContain('"sitekey":"0xKEY"');
		expect(html).toContain('"theme":"dark"');
		expect(html).toContain("challenges.cloudflare.com/turnstile/v0/api.js");
		expect(html).toContain("ReactNativeWebView.postMessage");
	});

	it("tells the app when the check cannot load", () => {
		expect(turnstileHtml("0xKEY", "light")).toContain(
			"onerror=\"send({type:'error'})\"",
		);
	});

	it("reads only its own messages", () => {
		expect(parseTurnstileMessage('{"type":"token","token":"abc"}')).toEqual({
			type: "token",
			token: "abc",
		});
		expect(parseTurnstileMessage('{"type":"expired"}')).toEqual({
			type: "expired",
		});
		expect(parseTurnstileMessage('{"type":"error"}')).toEqual({
			type: "error",
		});
		expect(parseTurnstileMessage('{"type":"token"}')).toBeNull();
		expect(parseTurnstileMessage("hello")).toBeNull();
	});
});
