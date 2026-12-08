import { describe, expect, it } from "bun:test";
import { authReturnPath } from "./auth-return-path";

describe("authReturnPath", () => {
	it("keeps a same-origin path with its query and hash", () => {
		expect(authReturnPath("/news?page=2#top")).toBe("/news?page=2#top");
	});

	it("falls back to the dashboard without a redirect", () => {
		expect(authReturnPath(undefined)).toBe("/dashboard");
		expect(authReturnPath("")).toBe("/dashboard");
	});

	it("uses the first value when the query repeats", () => {
		expect(authReturnPath(["/news", "https://evil.example"])).toBe("/news");
	});

	it("never leaves the site", () => {
		for (const value of [
			"https://evil.example/",
			"//evil.example",
			"/\\evil.example",
			"/\tevil",
			"javascript:alert(1)",
		]) {
			expect(authReturnPath(value)).toBe("/dashboard");
		}
	});
});
