import { describe, expect, it } from "bun:test";
import {
	DEFAULT_SITE_URL,
	loadNewsletterSettings,
	NewsletterConfigError,
	newsletterOrigin,
	newsletterProviderKey,
} from "./config.ts";

/** The words an admin reads for a setting the newsletter does not take. */
function fault(env: Record<string, string>): string {
	try {
		loadNewsletterSettings(env);
		return "no fault";
	} catch (error) {
		expect(error).toBeInstanceOf(NewsletterConfigError);
		return (error as Error).message;
	}
}

describe("newsletterProviderKey", () => {
	it("is the newsletter useSend key, trimmed, never the account mail key or a Resend key", () => {
		expect(
			newsletterProviderKey({ NEWSLETTER_USESEND_API_KEY: " us_key " })
		).toBe("us_key");
		expect(newsletterProviderKey({ USESEND_API_KEY: "us_account" })).toBe("");
		expect(newsletterProviderKey({ RESEND_KEY: "re_key" })).toBe("");
		expect(newsletterProviderKey({})).toBe("");
	});
});

describe("newsletterOrigin", () => {
	it("keeps the origin of an https address", () => {
		expect(newsletterOrigin("X", "https://updatenight.com/", true)).toBe(
			"https://updatenight.com"
		);
	});

	it("takes plain http for this machine only, never in production", () => {
		expect(newsletterOrigin("X", "http://localhost:3001", false)).toBe(
			"http://localhost:3001"
		);
		expect(() => newsletterOrigin("X", "http://localhost:3001", true)).toThrow(
			"X must start with https://"
		);
		expect(() =>
			newsletterOrigin("X", "http://updatenight.com", false)
		).toThrow("X must start with https://");
	});

	it("refuses a path, a user name or a query", () => {
		expect(() => newsletterOrigin("X", "https://example.com/p", true)).toThrow(
			"X must not hold a path"
		);
		expect(() =>
			newsletterOrigin("X", "https://u:p@example.com", true)
		).toThrow("X must be an origin only");
		expect(() =>
			newsletterOrigin("X", "https://example.com?x=1", true)
		).toThrow("X must be an origin only");
	});
});

describe("loadNewsletterSettings", () => {
	it("is off with the defaults when nothing is set", () => {
		const settings = loadNewsletterSettings({});
		expect(settings.enabled).toBe(false);
		expect(settings.sendEnabled).toBe(false);
		expect(settings.siteUrl).toBe(DEFAULT_SITE_URL);
		expect(settings.weeklyDay).toBe(6);
		expect(settings.sendPerSecond).toBe(1);
	});

	it("names the setting that is wrong", () => {
		expect(fault({ NEWSLETTER_ENABLED: "yes" })).toBe(
			"NEWSLETTER_ENABLED must be true or false"
		);
		expect(fault({ NEWSLETTER_WEEKLY_HOUR: "24" })).toBe(
			"NEWSLETTER_WEEKLY_HOUR must be a whole number from 0 to 23"
		);
		expect(fault({ NEWSLETTER_FROM: "hello@updatenight.com" })).toBe(
			'NEWSLETTER_FROM must look like "Name <address@domain>"'
		);
		expect(fault({ NEWSLETTER_TIMEZONE: "Mars/Base" })).toBe(
			"NEWSLETTER_TIMEZONE must be a time zone name such as Asia/Singapore"
		);
	});
});
