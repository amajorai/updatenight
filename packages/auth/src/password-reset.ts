// The emailed password link: "Forgot password" on the login page, and "Set
// a password" on the Account page of an account made with GitHub or Google.
// Either way the link goes to the address, so whoever opens it owns the
// address and may set the password of its one account.

interface ResetUser {
	email: string;
	emailVerified?: unknown;
	id: string;
	name?: string | null;
}

interface PasswordResetDependencies {
	/** Removes the authenticator app, passkeys and recovery codes of an account. */
	forgetMethods: (userId: string) => Promise<unknown>;
	/** Marks the address verified without the user update hooks, which would remove the password just set (verified-address.ts). */
	markVerified: (userId: string) => Promise<unknown>;
	/** Mails the link. */
	sendLink: (user: { email: string }, url: string) => Promise<unknown>;
	/** Ties the account to the Polar customer of its now proven address. */
	syncCustomer: (user: {
		email: string;
		emailVerified: true;
		id: string;
		name?: string | null;
	}) => Promise<unknown>;
}

/** How long the emailed link works, in seconds. */
export const PASSWORD_LINK_LIFETIME_SECONDS = 60 * 60;

/**
 * The password reset part of `emailAndPassword` of the auth server.
 *
 * better-auth 1.7.16 sets the password of the account, and creates it when
 * the account has none (an account made with a provider), then calls
 * onPasswordReset. Every session of the account is revoked first, so a
 * device signed in by anybody else is signed out.
 *
 * An account made with a password is not verified until its address is
 * proven, and opening this link proves it. It is marked verified here, past
 * the hooks, so a provider that joins it later finds it verified and leaves
 * the new password in place. The two-step methods added before that moment may
 * belong to anybody who typed the address, so they go first. A verified
 * account keeps its methods.
 */
export function passwordResetOptions({
	forgetMethods,
	markVerified,
	sendLink,
	syncCustomer,
}: PasswordResetDependencies) {
	return {
		sendResetPassword: async ({
			user,
			url,
		}: {
			url: string;
			user: ResetUser;
		}) => {
			await sendLink({ email: user.email }, url);
		},
		resetPasswordTokenExpiresIn: PASSWORD_LINK_LIFETIME_SECONDS,
		revokeSessionsOnPasswordReset: true,
		onPasswordReset: async ({ user }: { user: ResetUser }) => {
			if (user.emailVerified === true) {
				return;
			}
			await forgetMethods(user.id);
			await markVerified(user.id);
			try {
				await syncCustomer({
					email: user.email,
					emailVerified: true,
					id: user.id,
					name: user.name,
				});
			} catch {
				// failing Polar must not break setting a password
			}
		},
	};
}
