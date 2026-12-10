import { describe, expect, it } from "bun:test";
import {
	accountLinkingOptions,
	validateSocialUserInfo,
} from "./account-linking.ts";
import { configure, sendPasswordLink } from "./index.fixtures.ts";

// One address, one account: the server is given the linking rules of
// account-linking.ts and the emailed password link of password-reset.ts.
// Both are tested inside the real better-auth in
// account-linking.better-auth.test.ts. The stubs are in index.fixtures.ts.

describe("the auth server", () => {
	it("joins accounts by address with the rules of account-linking.ts", () => {
		const { auth } = configure();
		expect(auth.account.accountLinking).toEqual(accountLinkingOptions);
		expect(auth.user.validateUserInfo).toBe(validateSocialUserInfo);
	});

	it("mails the password link with the email package", async () => {
		const { auth } = configure();
		expect(auth.emailAndPassword.enabled).toBe(true);
		expect(auth.emailAndPassword.revokeSessionsOnPasswordReset).toBe(true);

		await auth.emailAndPassword.sendResetPassword({
			url: "https://api.updatenight.test/api/auth/reset-password/token",
			user: { email: "ada@example.com", id: "user-1" },
		});

		expect(sendPasswordLink).toHaveBeenCalledWith(
			{ email: "ada@example.com" },
			"https://api.updatenight.test/api/auth/reset-password/token"
		);
	});
});
