import { describe, expect, it } from "bun:test";
import {
	accountReturnPath,
	adminReturnPath,
	authDialogReturnPath,
	authReturnPath,
} from "./auth-return-path";

const OFF_SITE = [
	"https://evil.example/",
	"//evil.example",
	"/\\evil.example",
	"/\tevil",
	"/admin/..//evil.example",
	"/%2e//evil.example",
	"javascript:alert(1)",
];

describe("authReturnPath", () => {
	it("keeps a same-origin path with its query and hash", () => {
		expect(authReturnPath("/news?page=2#top")).toBe("/news?page=2#top");
	});

	it("falls back to home without a redirect", () => {
		expect(authReturnPath(undefined)).toBe("/");
		expect(authReturnPath("")).toBe("/");
	});

	it("uses the first value when the query repeats", () => {
		expect(authReturnPath(["/news", "https://evil.example"])).toBe("/news");
	});

	it("never leaves the site", () => {
		for (const value of OFF_SITE) {
			expect(authReturnPath(value)).toBe("/");
		}
	});
});

describe("adminReturnPath", () => {
	it("keeps the admin page with its filters", () => {
		for (const page of [
			"/admin",
			"/admin?tab=today",
			"/admin/domain-rating",
			"/admin/deals?status=draft&country=SG",
			"/admin/search?q=a%26b%20%2F%2Fc",
		]) {
			expect(adminReturnPath(page)).toBe(page);
		}
	});

	it("falls back to the admin home for anything else", () => {
		for (const value of [
			...OFF_SITE,
			null,
			"",
			"/",
			"/administrators",
			"/account",
			"/admin/../account",
			"/%2F%2Fevil.example",
		]) {
			expect(adminReturnPath(value)).toBe("/admin");
		}
	});
});

describe("accountReturnPath", () => {
	it("keeps the account page with its query", () => {
		for (const page of [
			"/account",
			"/account/referrals",
			"/account/two-step?next=%2Fadmin%2Fdeals",
		]) {
			expect(accountReturnPath(page)).toBe(page);
		}
	});

	it("falls back to the account page for anything else", () => {
		for (const value of [
			...OFF_SITE,
			null,
			"/accounting",
			"/admin",
			"/account/../admin",
		]) {
			expect(accountReturnPath(value)).toBe("/account");
		}
	});
});

describe("authDialogReturnPath", () => {
	it("goes back to the page under the dialog", () => {
		expect(authDialogReturnPath(undefined, "/tools?sort=new")).toBe(
			"/tools?sort=new"
		);
		expect(authDialogReturnPath("", "/news")).toBe("/news");
	});

	it("takes the redirect the link asked for first", () => {
		expect(authDialogReturnPath("/events/1", "/events")).toBe("/events/1");
		expect(authDialogReturnPath(["/cart", "/news"], "/tools")).toBe("/cart");
	});

	it("keeps the whole query of the page that asked, in the dialog too", () => {
		const page = "/confirm-email?token=a.b-c%2Bd%3D&from=mail";
		expect(authReturnPath(page)).toBe(page);
		expect(authDialogReturnPath(page, "/tools")).toBe(page);
		expect(authDialogReturnPath(undefined, page)).toBe(page);
	});

	it("does not go back to a sign in page", () => {
		for (const page of [
			"/login",
			"/signup?redirect=%2Fcart",
			"/forgot-password",
			"/reset-password?token=x",
		]) {
			expect(authDialogReturnPath(undefined, page)).toBe("/");
		}
	});

	it("falls back to home with nothing to go back to", () => {
		expect(authDialogReturnPath(undefined, null)).toBe("/");
		expect(authDialogReturnPath(undefined, undefined)).toBe("/");
	});

	it("never leaves the site, whether asked or from the page under", () => {
		for (const value of OFF_SITE) {
			expect(authDialogReturnPath(value, "/tools")).toBe("/");
			expect(authDialogReturnPath(undefined, value)).toBe("/");
		}
	});
});

describe("return paths stay on this site", () => {
	const HOSTILE = [
		...OFF_SITE,
		"\\\\evil.example",
		"/\\/evil.example",
		" //evil.example",
		"http:evil.example",
		"https:/evil.example",
		"data:text/html,hi",
		"/\nevil",
		"/\u007fevil",
	];

	const isLocalPath = (path: string) =>
		path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");

	it("never gives an address on another host, asked or from the page under", () => {
		for (const value of HOSTILE) {
			for (const path of [
				authReturnPath(value),
				authDialogReturnPath(value, "/tools"),
				authDialogReturnPath(undefined, value),
				authDialogReturnPath([value, "/news"], "/tools"),
			]) {
				expect(isLocalPath(path)).toBe(true);
				expect(new URL(path, "https://app.updatenight.com").host).toBe(
					"app.updatenight.com"
				);
			}
		}
	});

	it("keeps encoded characters as part of the path, not a new host", () => {
		expect(authReturnPath("/%2F%2Fevil.example")).toBe("/%2F%2Fevil.example");
		expect(authDialogReturnPath(undefined, "/%5C%5Cevil.example")).toBe(
			"/%5C%5Cevil.example"
		);
	});

	it("an unsafe redirect is not swapped for the page under", () => {
		expect(authDialogReturnPath("//evil.example", "/tools")).toBe("/");
	});
});
