import { describe, expect, test } from "bun:test";

import { getSafeRedirectPath } from "./redirect";

describe("getSafeRedirectPath", () => {
	test("keeps same-origin relative paths and their query", () => {
		expect(getSafeRedirectPath("/library?tab=saved#recent")).toBe(
			"/library?tab=saved#recent"
		);
		expect(getSafeRedirectPath("/")).toBe("/");
	});

	test("falls back for missing or external destinations", () => {
		expect(getSafeRedirectPath(null)).toBe("/");
		expect(getSafeRedirectPath(undefined)).toBe("/");
		expect(getSafeRedirectPath("")).toBe("/");
		expect(getSafeRedirectPath("dashboard")).toBe("/");
		expect(getSafeRedirectPath("//evil.example/login")).toBe("/");
		expect(getSafeRedirectPath("https://evil.example/login")).toBe("/");
		expect(getSafeRedirectPath("/\\evil.example/login")).toBe("/");
	});

	test("falls back for schemes and for anything in front of the first slash", () => {
		for (const destination of [
			"javascript:alert(1)",
			"data:text/html,<script>alert(1)</script>",
			" /dashboard",
			"\t//evil.example",
			"\\\\evil.example",
			"\\/evil.example",
		]) {
			expect(getSafeRedirectPath(destination)).toBe("/");
		}
	});

	// Browsers drop tabs and line breaks from a URL before they read it, so
	// "/<tab>/evil.example" is "//evil.example" to them.
	test("falls back when a tab or line break hides a second slash", () => {
		for (const destination of [
			"/\t/evil.example",
			"/\n/evil.example",
			"/\r\n/evil.example",
			"/\t\\evil.example",
		]) {
			expect(getSafeRedirectPath(destination)).toBe("/");
		}
	});

	// A backslash after the first slash starts a host for the URL parser, and
	// a host that cannot be read makes the parser throw.
	test("falls back for a destination that cannot be read as a URL", () => {
		expect(getSafeRedirectPath("/\\[::1")).toBe("/");
		expect(getSafeRedirectPath("/\\[evil.example]/login", "/login")).toBe(
			"/login"
		);
	});

	// The URL parser resolves dots, also encoded ones, and what is left can
	// start with two slashes: the address of another site.
	test("falls back when resolved dots leave a second slash", () => {
		for (const destination of [
			"/a/..//evil.example",
			"/.//evil.example",
			"/%2e//evil.example",
			"/admin/%2E%2e//evil.example?tab=1",
		]) {
			expect(getSafeRedirectPath(destination)).toBe("/");
		}
	});

	test("never returns anything but a path on this site", () => {
		for (const destination of [
			"/login?next=https://evil.example",
			"/%2F%2Fevil.example",
			"/a/../../b",
			"/./x/../y?q=//evil.example#//evil.example",
			"/@evil.example",
			"/:8443",
		]) {
			const safe = getSafeRedirectPath(destination);

			expect(safe.startsWith("/")).toBe(true);
			expect(safe.startsWith("//")).toBe(false);
			expect(safe).not.toContain("\\");
			expect(new URL(safe, "https://app.updatenight.test").origin).toBe(
				"https://app.updatenight.test"
			);
		}
		expect(getSafeRedirectPath("/a/../../b")).toBe("/b");
	});

	test("supports a caller-provided fallback", () => {
		expect(getSafeRedirectPath("/not-valid-for-this-flow", "/login")).toBe(
			"/not-valid-for-this-flow"
		);
		expect(getSafeRedirectPath("https://evil.example", "/login")).toBe(
			"/login"
		);
	});
});
