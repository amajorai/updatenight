/** What the account button knows of the signed-in person. */
export interface AccountIdentitySource {
	email?: string | null;
	name?: string | null;
	username?: string | null;
}

/**
 * The two lines of the account button: the name, and under it the @username,
 * or the email of an account that has not picked a username. Nothing is made
 * up: with only one of them known, there is one line.
 */
export function accountIdentity(user: AccountIdentitySource): {
	note: string | null;
	title: string;
} {
	const username = user.username?.trim();
	const handle = username ? `@${username}` : user.email?.trim() || null;
	const name = user.name?.trim();
	if (name) {
		return { note: handle, title: name };
	}
	return { note: null, title: handle ?? "Account" };
}

/** "Sign out @username", as the account menus of other apps say it. */
export function signOutLabel(user: AccountIdentitySource): string {
	const username = user.username?.trim();
	return username ? `Sign out @${username}` : "Sign out";
}
