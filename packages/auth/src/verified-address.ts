// What happens at the moment an address becomes verified: the hooks of a
// user update of the auth server.

// What the cleanup at verification needs of the auth server's internal
// adapter, and the session a request has just set, if any.
export interface VerificationContext {
	context: {
		internalAdapter: {
			deleteAccount: (accountId: string) => Promise<unknown>;
			deleteSessions: (tokens: string[]) => Promise<unknown>;
			findAccounts: (
				userId: string
			) => Promise<{ id: string; providerId: string }[]>;
			listSessions: (userId: string) => Promise<{ token: string }[]>;
			updateUser: (
				userId: string,
				data: { emailVerified: boolean }
			) => Promise<unknown>;
		};
		newSession?: { session?: { token?: string; userId?: string } } | null;
	};
	/** The headers and the route of the request. */
	headers?: Headers;
	path?: string;
}

interface VerifiedAccount {
	email?: string | null;
	emailVerified?: unknown;
	id?: string | null;
	name?: string | null;
}

interface VerifiedAddressDependencies {
	/** Removes the authenticator app, passkeys and recovery codes of an account. */
	forgetMethods: (userId: string) => Promise<unknown>;
	/** The account the headers of a request are signed in to. */
	signedInUserId: (headers: Headers) => Promise<string | undefined>;
	/** Ties the account to the Polar customer of its now proven address. */
	syncCustomer: (user: {
		email: string;
		emailVerified: true;
		id: string;
		name?: string | null;
	}) => Promise<unknown>;
}

// Requests that write emailVerified true. The before hook of a user update
// sees the data but not the user, the after hook sees the user but not the
// data; better-auth hands both the same context object of the request.
const verifyingRequests = new WeakSet<object>();

const EMAIL_LINK_PATH = "/verify-email";

// The link of the mail, opened by somebody who is signed in to that account:
// they can read the mailbox and they know the password (or whatever they
// signed in with). So nothing in the account can be somebody else's, and the
// password, the two-step methods and the sessions stay. When the session
// cannot be read, the answer is no.
async function openedByTheMember(
	userId: string,
	request: Partial<VerificationContext>,
	signedInUserId: VerifiedAddressDependencies["signedInUserId"]
): Promise<boolean> {
	if (request.path !== EMAIL_LINK_PATH || !request.headers) {
		return false;
	}
	try {
		return (await signedInUserId(request.headers)) === userId;
	} catch {
		return false;
	}
}

// Everybody else who proves the address is secured against who came before.
// An account made with email and password is not verified, so its password,
// its two-step methods and its sessions may belong to anybody who typed the
// address. When the address is proven (the link in the verification email, or
// a provider sign-in that vouches for it), that password and those methods
// are removed and every session is revoked except the one this request has
// just given to whoever proved it. If that fails, the account is set back to
// unverified and the request fails, so it is never left verified with the old
// password valid.
async function secureNewlyVerifiedAccount(
	userId: string,
	request: VerificationContext,
	forgetMethods: VerifiedAddressDependencies["forgetMethods"]
): Promise<void> {
	const adapter = request.context.internalAdapter;
	const kept = request.context.newSession?.session;
	const keptToken = kept?.userId === userId ? kept.token : undefined;
	try {
		await forgetMethods(userId);
		for (const account of await adapter.findAccounts(userId)) {
			if (account.providerId === "credential") {
				await adapter.deleteAccount(account.id);
			}
		}
		const revoked = (await adapter.listSessions(userId))
			.map((session) => session.token)
			.filter((token) => token !== keptToken);
		if (revoked.length > 0) {
			await adapter.deleteSessions(revoked);
		}
	} catch (error) {
		console.error(
			`[auth] removing the password, two-step methods and sessions of user ${userId} at email verification failed; setting the account back to unverified`
		);
		try {
			await adapter.updateUser(userId, { emailVerified: false });
		} catch {
			console.error(
				`[auth] user ${userId} could not be set back to unverified after a failed cleanup at email verification; check the account by hand`
			);
		}
		throw error;
	}
}

/**
 * `databaseHooks.user.update` of the auth server.
 *
 * better-auth 1.7.16 writes emailVerified true through these hooks only for
 * an account that is not verified yet: the link in the verification email
 * (updateUserByEmail) and a provider sign-in that vouches for the address
 * (updateUser, in oauth2/link-account). That provider sign-in is one that
 * joins the account at this moment (account-linking.ts lets it join an
 * unverified account), or one that was connected before from the signed-in
 * account. An admin edit that sends emailVerified true is treated the same
 * way. Outside a request there is nothing to clean up with, so such a write
 * is refused.
 *
 * The emailed password link also proves the address. It replaces the
 * password, forgets the two-step methods and revokes the sessions itself, and
 * marks the account verified without these hooks (password-reset.ts), so the
 * new password is kept.
 */
export function verifiedAddressHooks({
	forgetMethods,
	signedInUserId,
	syncCustomer,
}: VerifiedAddressDependencies) {
	return {
		before: (
			data: { emailVerified?: unknown } | null | undefined,
			context: Partial<VerificationContext> | null | undefined
		): Promise<void> => {
			if (data?.emailVerified !== true) {
				return Promise.resolve();
			}
			if (!context?.context?.internalAdapter) {
				return Promise.reject(
					new Error(
						"An address can only be marked verified inside an auth request"
					)
				);
			}
			verifyingRequests.add(context);
			return Promise.resolve();
		},
		// The moment an address becomes verified. Only then may the account
		// be linked to a Polar customer that existed before it, and only
		// after what was set before is removed.
		after: async (
			user: VerifiedAccount | null | undefined,
			context?: Partial<VerificationContext> | null
		): Promise<void> => {
			if (
				user?.emailVerified === true &&
				user.id &&
				context?.context &&
				verifyingRequests.has(context)
			) {
				verifyingRequests.delete(context);
				if (!(await openedByTheMember(user.id, context, signedInUserId))) {
					await secureNewlyVerifiedAccount(
						user.id,
						{ context: context.context },
						forgetMethods
					);
				}
			}
			if (!(user?.emailVerified === true && user.email && user.id)) {
				return;
			}
			try {
				await syncCustomer({
					email: user.email,
					emailVerified: true,
					id: user.id,
					name: user.name,
				});
			} catch {
				// failing Polar must not break email verification or sign-in
			}
		},
	};
}
