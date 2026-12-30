// What the profile form of /account sends, and what it says when it cannot.

import { ApiError, problemText } from "./api-error";

export interface AccountProfile {
	name: string;
	/** Empty for an account that has none, such as one made with GitHub. */
	username: string;
}

const NO_NAME = "Enter your name.";
const TOO_SHORT = "A username needs at least 3 characters.";
const NOT_ALLOWED =
	"A username can only have letters, numbers, dots and underscores.";

/** The error codes of Better Auth's username plugin, in plain words. */
const PROBLEMS: ReadonlyMap<unknown, string> = new Map([
	["USERNAME_IS_ALREADY_TAKEN", "That username is taken. Choose another."],
	["USERNAME_TOO_SHORT", TOO_SHORT],
	["USERNAME_TOO_LONG", "A username can have at most 30 characters."],
	["INVALID_USERNAME", NOT_ALLOWED],
	["INVALID_DISPLAY_USERNAME", NOT_ALLOWED],
]);

/**
 * The change to send for a filled-in form, or what is wrong with it. An
 * account without a username keeps none: the server refuses an empty one, and
 * would refuse the name with it.
 */
export function accountProfileChange(
	form: AccountProfile,
	saved: Partial<AccountProfile>
): { change: { name: string; username?: string } } | { problem: string } {
	const name = form.name.trim();
	const username = form.username.trim();
	if (!name) {
		return { problem: NO_NAME };
	}
	if (username) {
		return { change: { name, username } };
	}
	return saved.username ? { problem: TOO_SHORT } : { change: { name } };
}

/** What to tell the member when the server refused the change. */
export function accountProfileProblem(error: unknown): string {
	const code =
		error instanceof ApiError
			? (error.body as { code?: unknown } | null | undefined)?.code
			: null;
	return PROBLEMS.get(code) ?? problemText(error, "Please try again.");
}
