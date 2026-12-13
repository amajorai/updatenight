import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { useTurnstile } from "@/src/components/turnstile-widget";
import { authRequestError } from "./auth-errors";
import {
	CAPTCHA_HEADER,
	CAPTCHA_WORDS,
	captchaFetchOptions,
	turnstileSiteKey,
	turnstileTheme,
} from "./turnstile";

const LONG_DASH = /[–—]/;

describe("turnstileSiteKey", () => {
	test("a build without a key, or with a blank one, has no widget", () => {
		expect(turnstileSiteKey(undefined)).toBeUndefined();
		expect(turnstileSiteKey("")).toBeUndefined();
		expect(turnstileSiteKey("   ")).toBeUndefined();
	});

	test("a key is used as given, without spaces around it", () => {
		expect(turnstileSiteKey(" 0x4AAAAAAGiaVWJq8YmjsWBD ")).toBe(
			"0x4AAAAAAGiaVWJq8YmjsWBD"
		);
	});
});

describe("captchaFetchOptions", () => {
	test("sends the token in the header the Better Auth captcha plugin reads", () => {
		expect(CAPTCHA_HEADER).toBe("x-captcha-response");
		expect(captchaFetchOptions("a-token")).toEqual({
			headers: { "x-captcha-response": "a-token" },
		});
	});

	test("adds nothing without a token, so requests stay as they were", () => {
		expect(captchaFetchOptions(undefined)).toEqual({});
		expect(captchaFetchOptions(null)).toEqual({});
		expect(captchaFetchOptions("")).toEqual({});
	});
});

describe("turnstileTheme", () => {
	test("follows the site's dark theme, and is light otherwise", () => {
		expect(turnstileTheme("dark")).toBe("dark");
		expect(turnstileTheme("light")).toBe("light");
		expect(turnstileTheme(undefined)).toBe("light");
	});
});

describe("captcha errors of the auth server", () => {
	test("are said in plain words", () => {
		expect(
			authRequestError(
				{ code: "MISSING_RESPONSE", message: "Missing CAPTCHA response" },
				"Unable to sign in"
			)
		).toBe(CAPTCHA_WORDS.missing);
		expect(
			authRequestError(
				{
					code: "VERIFICATION_FAILED",
					message: "Captcha verification failed",
				},
				"Unable to sign in"
			)
		).toBe(CAPTCHA_WORDS.failed);
	});

	test("use no long dashes", () => {
		for (const words of Object.values(CAPTCHA_WORDS)) {
			expect(words).not.toMatch(LONG_DASH);
		}
	});
});

function Probe({ siteKey }: { siteKey?: string }) {
	const captcha = useTurnstile({ siteKey });
	return (
		<form>
			{captcha.widget}
			<output>{captcha.blocker() ?? "ready"}</output>
		</form>
	);
}

describe("useTurnstile", () => {
	test("draws nothing and blocks nothing in a build without a site key", () => {
		const html = renderToStaticMarkup(<Probe siteKey="" />);
		expect(html).not.toContain("turnstile");
		expect(html).toContain("<output>ready</output>");
	});

	test("draws the widget and waits for its token with a site key", () => {
		const html = renderToStaticMarkup(<Probe siteKey="test-site-key" />);
		expect(html).toContain('data-testid="turnstile"');
		expect(html).toContain(`<output>${CAPTCHA_WORDS.missing}</output>`);
	});
});
