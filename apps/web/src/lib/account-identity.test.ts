import { describe, expect, test } from "bun:test";
import { accountIdentity, signOutLabel } from "./account-identity";

describe("accountIdentity", () => {
	test("shows the name over the @username", () => {
		expect(
			accountIdentity({ email: "a@b.co", name: "Ada Lim", username: "ada" })
		).toEqual({ note: "@ada", title: "Ada Lim" });
	});

	test("shows the email of an account without a username", () => {
		expect(
			accountIdentity({ email: "a@b.co", name: "Ada Lim", username: null })
		).toEqual({ note: "a@b.co", title: "Ada Lim" });
		expect(
			accountIdentity({ email: "a@b.co", name: "Ada Lim", username: "  " })
		).toEqual({ note: "a@b.co", title: "Ada Lim" });
	});

	test("has one line when the name is missing", () => {
		expect(accountIdentity({ email: "a@b.co", username: "ada" })).toEqual({
			note: null,
			title: "@ada",
		});
		expect(accountIdentity({ email: "a@b.co" })).toEqual({
			note: null,
			title: "a@b.co",
		});
		expect(accountIdentity({})).toEqual({ note: null, title: "Account" });
	});

	test("never shows a line of filler text", () => {
		expect(accountIdentity({ name: "Ada Lim" })).toEqual({
			note: null,
			title: "Ada Lim",
		});
	});
});

describe("signOutLabel", () => {
	test("names the account that signs out", () => {
		expect(signOutLabel({ username: "ada" })).toBe("Sign out @ada");
		expect(signOutLabel({ username: null })).toBe("Sign out");
	});
});
