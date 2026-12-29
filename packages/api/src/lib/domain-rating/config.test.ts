import { describe, expect, it } from "bun:test";
import { domainRatingConfig, ratedDomain } from "./config.ts";

const KEY = "test-key";

describe("the domain that is scored", () => {
	it("is the one the site is registered under", () => {
		for (const [url, domain] of [
			["https://app.example.com", "example.com"],
			["https://example.com/", "example.com"],
			["https://www.news.example.co.uk", "example.co.uk"],
		] as const) {
			expect(ratedDomain({ SITE_URL: url })).toBe(domain);
		}
	});

	it("is none for a local address or one that does not read", () => {
		for (const url of ["http://localhost:3001", "http://127.0.0.1", "app"]) {
			expect(ratedDomain({ SITE_URL: url })).toBeNull();
		}
	});
});

describe("the settings", () => {
	it("are off without the key", () => {
		const SITE_URL = "https://app.example.com";
		expect(domainRatingConfig({ SITE_URL })).toBeNull();
		expect(
			domainRatingConfig({ OPEN_PAGE_RANK_API_KEY: "  ", SITE_URL })
		).toBeNull();
	});

	it("keep the email off unless its switch is exactly true", () => {
		const base = {
			OPEN_PAGE_RANK_API_KEY: KEY,
			SITE_URL: "https://app.example.com",
		};
		for (const [value, mailOn] of [
			[undefined, false],
			["false", false],
			["1", false],
			["true", true],
		] as const) {
			expect(
				domainRatingConfig({ ...base, DOMAIN_RATING_EMAIL_ENABLED: value })
			).toEqual({ apiKey: KEY, domain: "example.com", mailOn });
		}
	});
});
