import { apiBase } from "./api-base";

// The link in the mail that asks a new member to confirm their address
// (packages/auth/src/confirm-page.ts). The page shows whose address it is
// about, and asks the server only when its button is pressed.

export type ConfirmOutcome =
	/** Confirmed by the signed-in member: the password stays. */
	| "kept"
	/** Confirmed without signing in: now signed in, and the password is gone. */
	| "cleared"
	/** Somebody confirmed it before, so nothing changed now. */
	| "before"
	| "expired"
	| "broken"
	| "failed";

const BASE64_URL_DASH = /-/g;
const BASE64_URL_LINE = /_/g;

/**
 * The address a link is about, read from its token without checking it: only
 * to show it. The server checks the token. Null when there is none in it.
 */
export function linkEmail(token: string): string | null {
	try {
		const body = (token.split(".")[1] ?? "")
			.replace(BASE64_URL_DASH, "+")
			.replace(BASE64_URL_LINE, "/");
		const bytes = Uint8Array.from(atob(body), (one) => one.charCodeAt(0));
		const { email } = JSON.parse(new TextDecoder().decode(bytes));
		return typeof email === "string" && email ? email : null;
	} catch {
		return null;
	}
}

/** Two addresses of one account; the server keeps them in small letters. */
export function sameEmail(
	one: string | null | undefined,
	other: string | null | undefined
): boolean {
	return Boolean(one && other && one.toLowerCase() === other.toLowerCase());
}

function askServer(path: string): Promise<Response> {
	return fetch(`${apiBase()}/api/auth/${path}`, {
		cache: "no-store",
		credentials: "include",
	});
}

/** The address that is signed in here now; null when nobody is. */
async function signedInEmail(): Promise<string | null> {
	const answer = await askServer("get-session");
	const session = answer.ok ? await answer.json() : null;
	return session?.user?.email ?? null;
}

const REFUSED = new Map<string, ConfirmOutcome>([
	["TOKEN_EXPIRED", "expired"],
	["INVALID_TOKEN", "broken"],
	["USER_NOT_FOUND", "broken"],
]);

/** Confirms the address of the link. Never throws. */
export async function confirmEmail(
	token: string,
	email: string
): Promise<ConfirmOutcome> {
	try {
		const signedInBefore = sameEmail(await signedInEmail(), email);
		// `via` keeps the API from sending the request on to the web host,
		// where it already came from (apps/server/src/web-handoff.ts).
		const query = new URLSearchParams({ token, via: "web" });
		const answer = await askServer(`verify-email?${query}`);
		if (!answer.ok) {
			const refused = await answer.json().catch(() => null);
			return REFUSED.get(refused?.code) ?? "failed";
		}
		if (signedInBefore) {
			return "kept";
		}
		// A link that was used before signs nobody in.
		return sameEmail(await signedInEmail(), email) ? "cleared" : "before";
	} catch {
		return "failed";
	}
}
