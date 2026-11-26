import { describe, expect, test } from "bun:test";

import { getSafeRedirectPath } from "./redirect";

describe("getSafeRedirectPath", () => {
	test("keeps same-origin relative paths and their query", () => {
		expect(getSafeRedirectPath("/library?tab=saved#recent")).toBe(
			"/library?tab=saved#recent"
		);
	});

	test("falls back for missing or external destinations", () => {
		expect(getSafeRedirectPath(null)).toBe("/dashboard");
		expect(getSafeRedirectPath("dashboard")).toBe("/dashboard");
		expect(getSafeRedirectPath("//evil.example/login")).toBe("/dashboard");
		expect(getSafeRedirectPath("https://evil.example/login")).toBe(
			"/dashboard"
		);
		expect(getSafeRedirectPath("/\\evil.example/login")).toBe("/dashboard");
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
