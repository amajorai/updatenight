import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADS_ENABLED } from "../ads-flag";
import {
	isOfflinePage,
	normalizeOfflinePath,
	OFFLINE_MARKER_HEADER,
	OFFLINE_PAGE_BLOCKED,
	OFFLINE_PAGE_EXACT,
	OFFLINE_PAGE_PREFIXES,
	offlinePagePrefixes,
} from "./page-policy";
import { loadServiceWorker, TEST_ORIGIN } from "./sw-harness";

const { api } = loadServiceWorker();

function overlaps(a: string, b: string): boolean {
	return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

describe("the offline page allow list and the never-cache list", () => {
	test("do not overlap, in either direction", () => {
		for (const never of api.NEVER_CACHE_PATHS) {
			for (const allowed of [...OFFLINE_PAGE_PREFIXES, ...OFFLINE_PAGE_EXACT]) {
				expect(overlaps(never, allowed)).toBe(false);
			}
		}
	});

	test("no never-cache path, and nothing below one, is an offline page", () => {
		for (const never of api.NEVER_CACHE_PATHS) {
			for (const path of [
				never,
				`${never}/`,
				`${never}/x`,
				`${never}/tools`,
				`${never}/x/y?q=1`,
				never.toUpperCase(),
				`/${never}`,
				never.replace("/a", "/%61"),
			]) {
				expect(isOfflinePage(path)).toBe(false);
			}
		}
	});

	test("no allowed path is on the never-cache list of the worker", () => {
		for (const allowed of [...OFFLINE_PAGE_PREFIXES, ...OFFLINE_PAGE_EXACT]) {
			expect(api.isNeverCache(new URL(allowed, TEST_ORIGIN))).toBe(false);
			expect(api.isNeverCache(new URL(`${allowed}/x`, TEST_ORIGIN))).toBe(
				false
			);
		}
	});

	test("the blocked list of the policy holds every never-cache page section", () => {
		for (const never of api.NEVER_CACHE_PATHS) {
			expect(
				OFFLINE_PAGE_BLOCKED.some(
					(blocked) => never === blocked || never.startsWith(`${blocked}/`)
				)
			).toBe(true);
		}
	});

	test("both sides bring a path to the same normal form", () => {
		for (const path of [
			"/Tools/",
			"//tools//cursor",
			"/%74ools",
			"/TOOLS/Cursor/",
			"/",
			"",
			"/tools/%E0%A4%A",
		]) {
			expect(normalizeOfflinePath(path)).toBe(api.normalizePath(path));
		}
	});
});

describe("isOfflinePage", () => {
	test("allows the catalog, the visitor's lists and the offline page", () => {
		for (const path of [
			"/",
			"/tools",
			"/tools/cursor",
			"/skills/some-skill",
			"/mcp/github",
			"/libraries/shadcn/button",
			"/news",
			"/search",
			"/library",
			"/stacks/yours",
			"/offline",
			"/publishers/acme",
			"/Tools/Cursor/",
		]) {
			expect(isOfflinePage(path)).toBe(true);
		}
		expect(isOfflinePage("/tools", "?category=code-editors")).toBe(true);
		expect(isOfflinePage("/search", "?q=state+machines")).toBe(true);
		expect(isOfflinePage("/tools", "?_rsc=abc12")).toBe(true);
	});

	test("fails closed for everything that is not listed", () => {
		for (const path of [
			"/profile",
			"/portfolio",
			"/messages",
			"/messages/requests",
			"/login",
			"/signup",
			"/sponsorships/onboard",
			"/publishers/acme/claim",
			"/unknown",
			"/toolsmith",
			"/libraryx",
			"/sw.js",
			"/og/tool/cursor",
			"/api/anything",
			"tools",
			"",
		]) {
			expect(isOfflinePage(path)).toBe(false);
		}
	});

	test("only the exact home path, not everything below it", () => {
		expect(isOfflinePage("/")).toBe(true);
		expect(isOfflinePage("//")).toBe(true);
		expect(isOfflinePage("/x")).toBe(false);
	});

	test("the advertising plans are kept only while their flag is on", () => {
		expect(offlinePagePrefixes(false)).not.toContain("/advertise");
		expect(offlinePagePrefixes(true)).toContain("/advertise");
		// The list in use follows the flag of this build.
		expect(isOfflinePage("/advertise")).toBe(ADS_ENABLED);
	});

	test("a query parameter named after token, code or state blocks the page", () => {
		for (const search of [
			"?token=abc",
			"code=abc&state=xyz",
			"?access_token=abc",
			"?q=1&resetToken=abc",
		]) {
			expect(isOfflinePage("/tools", search)).toBe(false);
		}
	});

	test("paths that try to get around the rules are refused", () => {
		for (const path of [
			"/tools/../admin",
			"/tools/..%2fadmin",
			"/tools/%252e%252e/admin",
			"/tools%5c..%5cadmin",
			"/tools/%00",
			"/tools/%E0%A4%A",
			"/tools/./x",
		]) {
			expect(isOfflinePage(path)).toBe(false);
		}
	});
});

describe("proxy.ts", () => {
	const source = readFileSync(
		join(import.meta.dirname, "../../../proxy.ts"),
		"utf8"
	);

	test("sets the marker from the policy and from nothing in the request", () => {
		expect(source).toContain("isOfflinePage(");
		expect(source).toContain("OFFLINE_MARKER_HEADER");
		// The marker is never copied from a request header.
		expect(source).not.toContain("request.headers.get");
		expect(source).not.toContain("headers.get(OFFLINE_MARKER_HEADER");
	});

	test("the header name is the one the worker reads", () => {
		const worker = readFileSync(
			join(import.meta.dirname, "../../../public/sw-config.js"),
			"utf8"
		);
		expect(worker).toContain(
			`const HEADER_OFFLINE_ALLOWED = "${OFFLINE_MARKER_HEADER.toLowerCase()}"`
		);
	});
});
