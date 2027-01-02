import { describe, expect, it } from "bun:test";
import { confirmPageUrl } from "./confirm-page.ts";

const WEB = "https://app.updatenight.test";
const LINK = "https://api.updatenight.test/api/auth/verify-email";

const pageFor = (callback?: string) => {
	const link = new URL(LINK);
	link.searchParams.set("token", "a.b-c_d.e");
	if (callback !== undefined) {
		link.searchParams.set("callbackURL", callback);
	}
	return confirmPageUrl(link.href, WEB);
};

describe("the page the confirmation mail opens", () => {
	it("is on the web app and has the token of the link", () => {
		expect(pageFor()).toBe(`${WEB}/confirm-email?token=a.b-c_d.e`);
		// Sign-up asks for no page, which better-auth writes as "/".
		expect(pageFor("/")).toBe(pageFor());
	});

	it("goes on to the page that asked for the mail", () => {
		for (const callback of [
			"/accept-invitation/one",
			`${WEB}/accept-invitation/one`,
		]) {
			expect(new URL(pageFor(callback)).searchParams.get("next")).toBe(
				"/accept-invitation/one"
			);
		}
	});

	it("never goes on to another site", () => {
		for (const callback of [
			"https://evil.example/login",
			"//evil.example/login",
			"updatenight://account",
			"javascript:alert(1)",
			"https://",
		]) {
			expect(pageFor(callback)).toBe(pageFor());
		}
	});
});
