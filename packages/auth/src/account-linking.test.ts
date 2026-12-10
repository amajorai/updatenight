import { describe, expect, test } from "bun:test";
import {
	accountLinkingOptions,
	SOCIAL_LINK_EMAIL_UNVERIFIED,
	SOCIAL_SIGNUP_EMAIL_UNVERIFIED,
	validateSocialUserInfo,
} from "./account-linking";

const fromProvider = (action: string, emailVerified: unknown) => ({
	source: { action, method: "oauth" },
	user: { emailVerified },
});

describe("validateSocialUserInfo", () => {
	test("refuses an account made from a provider address that is not verified", () => {
		expect(validateSocialUserInfo(fromProvider("create-user", false))).toEqual({
			error: SOCIAL_SIGNUP_EMAIL_UNVERIFIED,
			errorDescription: expect.any(String),
		});
	});

	test("refuses to connect a provider whose address is not verified", () => {
		expect(
			validateSocialUserInfo(fromProvider("link-account", undefined))
		).toEqual({
			error: SOCIAL_LINK_EMAIL_UNVERIFIED,
			errorDescription: expect.any(String),
		});
	});

	test("lets a verified provider address make or connect an account", () => {
		expect(
			validateSocialUserInfo(fromProvider("create-user", true))
		).toBeUndefined();
		expect(
			validateSocialUserInfo(fromProvider("link-account", true))
		).toBeUndefined();
	});

	test("only true counts as verified", () => {
		expect(validateSocialUserInfo(fromProvider("create-user", "true"))).toEqual(
			expect.objectContaining({ error: SOCIAL_SIGNUP_EMAIL_UNVERIFIED })
		);
	});

	test("leaves the sign-in of an existing account alone", () => {
		expect(
			validateSocialUserInfo(fromProvider("sign-in", false))
		).toBeUndefined();
	});

	test("leaves sign-up with email and password alone", () => {
		expect(
			validateSocialUserInfo({
				source: { action: "create-user", method: "email" },
				user: { emailVerified: false },
			})
		).toBeUndefined();
	});
});

describe("accountLinkingOptions", () => {
	test("joins by address, keeps the last way in, trusts no unverified provider", () => {
		expect(accountLinkingOptions).toEqual({
			enabled: true,
			requireLocalEmailVerified: false,
		});
		expect(accountLinkingOptions).not.toHaveProperty("allowUnlinkingAll");
		expect(accountLinkingOptions).not.toHaveProperty("trustedProviders");
		expect(accountLinkingOptions).not.toHaveProperty("allowDifferentEmails");
	});
});
