import { describe, expect, test } from "bun:test";
import {
	DEFAULT_DOCS_URL,
	DEFAULT_SITE_URL,
	docsUrlFrom,
	SITE_URL_ENV,
	serverSiteUrl,
	siteHostOf,
	siteUrlFrom,
} from "./site";

describe("site address", () => {
	test("the default is the address the app answers on today", () => {
		expect(DEFAULT_SITE_URL).toBe("https://app.updatenight.com");
		expect(siteUrlFrom(undefined)).toBe(DEFAULT_SITE_URL);
		expect(siteUrlFrom(null)).toBe(DEFAULT_SITE_URL);
		expect(siteUrlFrom("   ")).toBe(DEFAULT_SITE_URL);
	});

	test("a set value wins and loses its trailing slashes", () => {
		expect(siteUrlFrom("https://updatenight.com//")).toBe(
			"https://updatenight.com"
		);
		expect(siteUrlFrom(" https://updatenight.com ")).toBe(
			"https://updatenight.com"
		);
	});

	test("the docs address falls back to the public docs site", () => {
		expect(DEFAULT_DOCS_URL).toBe("https://app.updatenight.com/docs");
		expect(docsUrlFrom(undefined)).toBe(DEFAULT_DOCS_URL);
		expect(docsUrlFrom("  ")).toBe(DEFAULT_DOCS_URL);
		expect(docsUrlFrom("http://localhost:4000/")).toBe("http://localhost:4000");
	});

	test("the host of the address names the analytics domain", () => {
		expect(siteHostOf(DEFAULT_SITE_URL)).toBe("app.updatenight.com");
		expect(siteHostOf("https://updatenight.com")).toBe("updatenight.com");
		expect(siteHostOf("http://localhost:3001")).toBe("localhost:3001");
	});

	test("the server reads SITE_URL on every call", () => {
		expect(SITE_URL_ENV).toBe("SITE_URL");
		expect(serverSiteUrl({})).toBe(DEFAULT_SITE_URL);
		expect(serverSiteUrl({ SITE_URL: "https://updatenight.com/" })).toBe(
			"https://updatenight.com"
		);
		const saved = process.env.SITE_URL;
		try {
			process.env.SITE_URL = "https://updatenight.com";
			expect(serverSiteUrl()).toBe("https://updatenight.com");
			process.env.SITE_URL = "";
			expect(serverSiteUrl()).toBe(DEFAULT_SITE_URL);
		} finally {
			if (saved === undefined) {
				delete process.env.SITE_URL;
			} else {
				process.env.SITE_URL = saved;
			}
		}
	});
});
