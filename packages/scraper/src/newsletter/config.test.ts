import { describe, expect, it } from "bun:test";
import { emailsUrlOfSetting } from "@updatenight/email/usesend";
import { NewsletterConfigError, newsletterProviderUrl } from "./config.ts";

const HOSTED = "https://app.usesend.com/api/v1/emails";
const NOT_HTTPS = "USESEND_URL must start with https://";
const ORIGIN_ONLY = "USESEND_URL must be an origin only";

/** The words an admin reads for a USESEND_URL the newsletter does not take. */
function fault(env: Record<string, string>): string {
	try {
		return `no fault, ${newsletterProviderUrl(env)}`;
	} catch (error) {
		expect(error).toBeInstanceOf(NewsletterConfigError);
		return (error as Error).message;
	}
}

describe("newsletterProviderUrl", () => {
	it("is the emails address of USESEND_URL, or of the hosted useSend", () => {
		expect(newsletterProviderUrl({})).toBe(HOSTED);
		expect(newsletterProviderUrl({ USESEND_URL: "  " })).toBe(HOSTED);
		expect(
			newsletterProviderUrl({ USESEND_URL: " https://send.example.com/ " })
		).toBe("https://send.example.com/api/v1/emails");
		expect(
			newsletterProviderUrl({ USESEND_URL: "https://send.example.com:8443//" })
		).toBe("https://send.example.com:8443/api/v1/emails");
	});

	it("takes plain http for this machine only, never in production", () => {
		for (const USESEND_URL of [
			"http://127.0.0.1:4399",
			"http://localhost:4399",
		]) {
			expect(newsletterProviderUrl({ USESEND_URL })).toBe(
				`${USESEND_URL}/api/v1/emails`
			);
			expect(fault({ USESEND_URL, NODE_ENV: "production" })).toBe(NOT_HTTPS);
		}
		expect(fault({ USESEND_URL: "http://send.example.com" })).toBe(NOT_HTTPS);
		expect(fault({ USESEND_URL: "ftp://send.example.com" })).toBe(NOT_HTTPS);
	});

	it("says what is wrong with the setting, where the other mail answers null", () => {
		expect(fault({ USESEND_URL: "not a url" })).toBe(
			"USESEND_URL is not a web address"
		);
		expect(emailsUrlOfSetting("not a url", false)).toBeNull();
		expect(emailsUrlOfSetting("http://send.example.com", false)).toBeNull();
	});

	it("refuses a setting that holds more than an origin, which the other mail cuts off", () => {
		const path = "https://send.example.com/api/v1";
		expect(fault({ USESEND_URL: path })).toBe(
			"USESEND_URL must not hold a path"
		);
		for (const USESEND_URL of [
			"https://someone:secret@send.example.com",
			"https://send.example.com?team=1",
			"https://send.example.com/#top",
			// A query is named before a path.
			"https://send.example.com/api?team=1",
		]) {
			expect(fault({ USESEND_URL })).toBe(ORIGIN_ONLY);
			// The account mail and the deals mail keep the origin and go on.
			expect(emailsUrlOfSetting(USESEND_URL, true)).toBe(
				"https://send.example.com/api/v1/emails"
			);
		}
		expect(emailsUrlOfSetting(path, true)).toBe(
			"https://send.example.com/api/v1/emails"
		);
	});
});
