import { describe, expect, mock, test } from "bun:test";
import {
	PASSWORD_LINK_LIFETIME_SECONDS,
	passwordResetOptions,
} from "./password-reset";

function setUp(syncFails = false) {
	const forgetMethods = mock(async (_userId: string) => undefined);
	const markVerified = mock(async (_userId: string) => undefined);
	const sendLink = mock((_user: { email: string }, _url: string) =>
		Promise.resolve(0)
	);
	const syncCustomer = mock((_user: unknown) =>
		syncFails ? Promise.reject(new Error("Polar is down")) : Promise.resolve(0)
	);
	const options = passwordResetOptions({
		forgetMethods,
		markVerified,
		sendLink,
		syncCustomer,
	});
	return { forgetMethods, markVerified, options, sendLink, syncCustomer };
}

const ada = {
	email: "ada@example.com",
	id: "user-1",
	name: "Ada",
};

describe("passwordResetOptions", () => {
	test("mails the link to the address of the account", async () => {
		const { options, sendLink } = setUp();
		await options.sendResetPassword({
			url: "https://api.updatenight.test/api/auth/reset-password/t",
			user: { ...ada, emailVerified: false },
		});
		expect(sendLink).toHaveBeenCalledWith(
			{ email: "ada@example.com" },
			"https://api.updatenight.test/api/auth/reset-password/t"
		);
	});

	test("the link works for an hour and signs every device out", () => {
		const { options } = setUp();
		expect(PASSWORD_LINK_LIFETIME_SECONDS).toBe(3600);
		expect(options.resetPasswordTokenExpiresIn).toBe(3600);
		expect(options.revokeSessionsOnPasswordReset).toBe(true);
	});

	test("an opened link proves an unverified address and syncs the Polar customer", async () => {
		const { markVerified, options, syncCustomer } = setUp();
		await options.onPasswordReset({ user: { ...ada, emailVerified: false } });
		expect(markVerified).toHaveBeenCalledWith("user-1");
		expect(syncCustomer).toHaveBeenCalledWith({
			email: "ada@example.com",
			emailVerified: true,
			id: "user-1",
			name: "Ada",
		});
	});

	test("an opened link starts an unverified account without earlier methods", async () => {
		const { forgetMethods, markVerified, options } = setUp();
		await options.onPasswordReset({ user: { ...ada, emailVerified: false } });
		expect(forgetMethods).toHaveBeenCalledWith("user-1");

		// Not verified when the methods could not be removed.
		markVerified.mockClear();
		forgetMethods.mockImplementationOnce(() =>
			Promise.reject(new Error("db down"))
		);
		await expect(
			options.onPasswordReset({ user: { ...ada, emailVerified: false } })
		).rejects.toThrow("db down");
		expect(markVerified).not.toHaveBeenCalled();
	});

	test("a verified account is left as it is", async () => {
		const { forgetMethods, markVerified, options, syncCustomer } = setUp();
		await options.onPasswordReset({ user: { ...ada, emailVerified: true } });
		expect(forgetMethods).not.toHaveBeenCalled();
		expect(markVerified).not.toHaveBeenCalled();
		expect(syncCustomer).not.toHaveBeenCalled();
	});

	test("a failing Polar does not break setting the password", async () => {
		const { markVerified, options } = setUp(true);
		await expect(
			options.onPasswordReset({ user: { ...ada, emailVerified: false } })
		).resolves.toBeUndefined();
		expect(markVerified).toHaveBeenCalledWith("user-1");
	});
});
