// The rows of "Sign-in methods" on the Account page: the password, and each
// GitHub or Google sign-in. One address is one account, so every row is a
// way into the same account (packages/auth/src/account-linking.ts).

import {
	SOCIAL_PROVIDER_IDS,
	type SocialProviderId,
} from "@updatenight/auth/social-providers";

/** The provider id better-auth gives the email and password sign-in. */
export const PASSWORD_METHOD = "credential";

export type SignInMethodId = typeof PASSWORD_METHOD | SocialProviderId;

export interface SignInMethodRow {
	/** False for the last way in: the server refuses to remove it. */
	canDisconnect: boolean;
	connected: boolean;
	id: SignInMethodId;
}

/**
 * The rows to show, in a fixed order. `linked` are the provider ids of the
 * account's sign-ins, `registered` the providers the server can sign in
 * with now. A provider the server no longer registers still shows while it
 * is connected, so it can be disconnected; one it does not register and
 * that is not connected is left out, since it could not be connected.
 */
export function signInMethodRows(
	linked: readonly string[],
	registered: readonly SocialProviderId[]
): SignInMethodRow[] {
	const methods = new Set(linked);
	const canDisconnect = methods.size > 1;
	const rows: SignInMethodRow[] = [
		{
			canDisconnect: false,
			connected: methods.has(PASSWORD_METHOD),
			id: PASSWORD_METHOD,
		},
	];
	for (const provider of SOCIAL_PROVIDER_IDS) {
		const connected = methods.has(provider);
		if (connected || registered.includes(provider)) {
			rows.push({
				canDisconnect: connected && canDisconnect,
				connected,
				id: provider,
			});
		}
	}
	return rows;
}
