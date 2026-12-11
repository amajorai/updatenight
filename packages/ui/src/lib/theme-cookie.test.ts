import { describe, expect, it } from "bun:test";
import {
	THEME_FROM_COOKIE_SCRIPT,
	themeCookie,
	themeCookieDomain,
} from "./theme-cookie";

describe("themeCookieDomain", () => {
	it("shares the cookie across every updatenight.com host", () => {
		expect(themeCookieDomain("app.updatenight.com")).toBe("updatenight.com");
		expect(themeCookieDomain("docs.updatenight.com")).toBe("updatenight.com");
		expect(themeCookieDomain("updatenight.com")).toBe("updatenight.com");
	});

	it("keeps it with the host anywhere else", () => {
		expect(themeCookieDomain("localhost")).toBeNull();
		expect(themeCookieDomain("notupdatenight.com")).toBeNull();
	});
});

describe("themeCookie", () => {
	it("writes the theme for the parent domain", () => {
		expect(themeCookie("light", "app.updatenight.com", true)).toBe(
			"un-theme=light; Path=/; Max-Age=31536000; SameSite=Lax; Domain=updatenight.com; Secure"
		);
	});

	it("leaves the domain and Secure out on a local http host", () => {
		expect(themeCookie("dark", "localhost", false)).toBe(
			"un-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax"
		);
	});

	it("refuses anything but a theme", () => {
		expect(
			themeCookie("blue; Domain=evil.test", "localhost", false)
		).toBeNull();
	});
});

describe("THEME_FROM_COOKIE_SCRIPT", () => {
	function run(cookie: string): string | null {
		const store = new Map<string, string>();
		const document = { cookie };
		const localStorage = {
			setItem: (key: string, value: string) => store.set(key, value),
		};
		new Function("document", "localStorage", THEME_FROM_COOKIE_SCRIPT)(
			document,
			localStorage
		);
		return store.get("theme") ?? null;
	}

	it("copies the app's theme into the docs' storage", () => {
		expect(run("a=1; un-theme=light; b=2")).toBe("light");
		expect(run("un-theme=system")).toBe("system");
	});

	it("does nothing without a valid cookie", () => {
		expect(run("a=1")).toBeNull();
		expect(run("un-theme=purple")).toBeNull();
		expect(run("xun-theme=dark")).toBeNull();
	});
});
