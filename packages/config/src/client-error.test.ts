import { describe, expect, it } from "bun:test";
import {
	normalizeClientError,
	scrubPage,
	scrubText,
	summarizeUserAgent,
} from "./client-error.ts";

const GOOD = {
	errorId: "7kq2m9xd4tpa",
	source: "boundary",
	name: "TypeError",
	message: "Cannot read properties of undefined (reading 'title')",
	stack:
		"TypeError: Cannot read properties of undefined\n    at Feed (https://updatenight.com/_next/static/chunks/app/page-3f2a9c1e.js?v=abc:1:200)",
	digest: "1234567890",
	page: "/posts/abc?tab=replies#top",
	build: "mbx1k2abc9",
	commit: "31B1847CFD90CC2DF66810E41C6D39BA69884824",
	lastRequestId: "a1b2c3d4e5f6",
	requestId: "x9y8z7w6v5u4",
	missingStyles: ["https://updatenight.com/_next/static/chunks/a1b2.css?v=abc"],
	pageState: {
		loaded: true,
		partWaiting: false,
		partWaitingAtEnd: true,
		readyState: "interactive",
		receivedBytes: 577_000,
		title: "not kept",
	},
	viewport: "390x844",
};

describe("a client error report", () => {
	it("keeps a well formed report, cleaned", () => {
		const report = normalizeClientError(GOOD);
		expect(report).toEqual({
			build: "mbx1k2abc9",
			commit: "31b1847cfd90cc2df66810e41c6d39ba69884824",
			digest: "1234567890",
			errorId: "7kq2m9xd4tpa",
			lastRequestId: "a1b2c3d4e5f6",
			message: "Cannot read properties of undefined (reading 'title')",
			missingStyles: ["https://updatenight.com/_next/static/chunks/a1b2.css"],
			name: "TypeError",
			page: "/posts/abc",
			pageState: {
				loaded: true,
				partWaiting: false,
				partWaitingAtEnd: true,
				readyState: "interactive",
				receivedBytes: 577_000,
			},
			requestId: "x9y8z7w6v5u4",
			source: "boundary",
			stack:
				"TypeError: Cannot read properties of undefined\n    at Feed (https://updatenight.com/_next/static/chunks/app/page-3f2a9c1e.js:1:200)",
			viewport: "390x844",
		});
	});

	it("refuses what is not a report", () => {
		expect(normalizeClientError(null)).toBeNull();
		expect(normalizeClientError("boom")).toBeNull();
		expect(normalizeClientError({ ...GOOD, errorId: "bad id" })).toBeNull();
		expect(normalizeClientError({ ...GOOD, source: "server" })).toBeNull();
		expect(
			normalizeClientError({ ...GOOD, message: "", name: undefined })
		).toBeNull();
	});

	it("drops fields of the wrong form instead of logging them", () => {
		const report = normalizeClientError({
			...GOOD,
			build: "<b>",
			commit: "main",
			lastRequestId: "line\nbreak",
			requestId: 42,
			missingStyles: [7, ""],
			pageState: { partWaiting: true, readyState: "gone" },
			viewport: "huge",
			stack: 7,
		});
		expect(report?.missingStyles).toBeNull();
		expect(report?.pageState).toBeNull();
		expect(report?.build).toBeNull();
		expect(report?.commit).toBeNull();
		expect(report?.lastRequestId).toBeNull();
		expect(report?.requestId).toBeNull();
		expect(report?.viewport).toBeNull();
		expect(report?.stack).toBeNull();
	});

	it("clips long fields", () => {
		const report = normalizeClientError({
			...GOOD,
			message: "m".repeat(2000),
			missingStyles: Array.from({ length: 9 }, () => "c".repeat(900)),
			stack: "s".repeat(20_000),
		});
		expect(report?.missingStyles?.map((style) => style.length)).toEqual([
			300, 300, 300,
		]);
		expect(report?.message.length).toBe(500);
		expect(report?.stack?.length).toBe(4000);
	});
});

describe("what a log may hold", () => {
	it("takes out emails, signed tokens and address queries", () => {
		const token = "bWFkZS11cC1yZWFkZXI.c2lnbmF0dXJlLW9mLWEtbWFkZS11cC10b2tlbg";
		expect(
			scrubText(
				`dup key { email: "ann@example.com" } at https://x.test/a?token=${token}#h and ${token}`,
				500
			)
		).toBe('dup key { email: "[email]" } at https://x.test/a and [token]');
		expect(scrubText("a\u0000b", 10)).toBe("ab");
		expect(scrubText("abcdef", 3)).toBe("abc");
	});

	it("keeps a page path without query, hash or token parts", () => {
		expect(scrubPage("/settings?tab=billing#plan")).toBe("/settings");
		expect(scrubPage(`/newsletter/u/${"a".repeat(40)}`)).toBe(
			"/newsletter/u/[token]"
		);
		expect(scrubPage("people/ann@example.com")).toBe("/people/[email]");
	});
});

describe("a device summary", () => {
	it("names browser, system and device without anything personal", () => {
		expect(
			summarizeUserAgent(
				"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
			)
		).toEqual({ browser: "Safari 18", device: "mobile", os: "iOS" });
		expect(
			summarizeUserAgent(
				"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"
			)
		).toEqual({ browser: "Edge 131", device: "desktop", os: "Windows" });
		expect(
			summarizeUserAgent(
				"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
			)
		).toEqual({ browser: "Chrome 131", device: "mobile", os: "Android" });
		expect(
			summarizeUserAgent(
				"Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0"
			)
		).toEqual({ browser: "Firefox 133", device: "desktop", os: "macOS" });
		expect(summarizeUserAgent(null)).toEqual({
			browser: "other",
			device: "desktop",
			os: "other",
		});
	});
});
