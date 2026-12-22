import type {
	TwoStepMethod,
	TwoStepStatus,
} from "@updatenight/config/two-step";
import { digestOf } from "./refusal";

// The browser's calls for the own two-step sign-in. An answer that is not a
// success becomes an Error with the server's words; when the server wants a
// second step first, the error carries that (see refusal.ts) and `confirmed`
// asks for it.

const FAILED = "That did not work. Try again in a moment.";
/** What better-auth says when a session is too old to add a passkey to. */
const OLD_SESSION = "SESSION_NOT_FRESH";

/**
 * What the two-factor and passkey plugins say, in plain words, by the code of
 * the answer.
 */
const PLUGIN_WORDS: ReadonlyMap<unknown, string> = new Map([
	[
		"ACCOUNT_TEMPORARILY_LOCKED",
		"Too many wrong codes. Wait 15 minutes, then try again.",
	],
	["AUTHENTICATION_FAILED", "That passkey did not work. Try again."],
	[
		"INVALID_BACKUP_CODE",
		"That recovery code is not right or was used before.",
	],
	["INVALID_CODE", "That code is not right. Check the app and try again."],
	["INVALID_PASSWORD", "That password is not right."],
	["INVALID_TWO_FACTOR_COOKIE", "That took too long. Start again."],
	["PASSKEY_NOT_FOUND", "That passkey does not belong to an account here."],
	[OLD_SESSION, "Your sign-in is too old for this. Sign in again first."],
	["TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE", "Too many wrong codes. Start again."],
]);

/** The error of a two-step call, with the code of the server's answer. */
export class TwoStepError extends Error {
	readonly code: string | null;
	readonly digest?: string;

	constructor(body: unknown) {
		const { code, error, message } = (body ?? {}) as Record<string, unknown>;
		const words = [PLUGIN_WORDS.get(code), error, message].find(
			(text): text is string => typeof text === "string" && text !== ""
		);
		super(words ?? FAILED);
		this.name = "TwoStepError";
		this.code = typeof code === "string" ? code : null;
		this.digest = digestOf(body);
	}
}

export function needsNewSignIn(error: unknown): boolean {
	return (
		error instanceof TwoStepError &&
		(error.code === OLD_SESSION || error.code === "TWO_STEP_SIGN_IN_AGAIN")
	);
}

export async function twoStepFetch<T>(
	path: string,
	body?: unknown
): Promise<T> {
	const response = await fetch(`/api${path}`, {
		cache: "no-store",
		...(body !== undefined && {
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
			method: "POST",
		}),
	});
	const answer = await response.json().catch(() => null);
	if (!response.ok) {
		throw new TwoStepError(answer);
	}
	return answer as T;
}

export function fetchTwoStepStatus(): Promise<TwoStepStatus> {
	return twoStepFetch<TwoStepStatus>("/two-step");
}

/** One answer of the confirm dialog. */
export type ConfirmAnswer =
	| { code: string; method: Exclude<TwoStepMethod, "passkey"> }
	| { method: "passkey"; response: unknown };

export function sendConfirm(
	answer: ConfirmAnswer,
	action?: string
): Promise<unknown> {
	return twoStepFetch("/two-step/confirm", { ...answer, action });
}

export interface AppSetup {
	backupCodes: string[];
	totpURI: string;
}

/** Starts a new authenticator app; it counts after its first code. */
export function startApp(password?: string): Promise<AppSetup> {
	return twoStepFetch<AppSetup>("/auth/two-factor/enable", { password });
}

export function finishApp(code: string): Promise<unknown> {
	return twoStepFetch("/auth/two-factor/verify-totp", { code });
}

export function removeApp(password?: string): Promise<unknown> {
	return twoStepFetch("/auth/two-factor/disable", { password });
}

export interface PasskeyRow {
	createdAt?: string | null;
	id: string;
	name?: string | null;
}

export function listPasskeys(): Promise<PasskeyRow[]> {
	return twoStepFetch<PasskeyRow[]>("/auth/passkey/list-user-passkeys");
}

export function removePasskey(id: string): Promise<unknown> {
	return twoStepFetch("/auth/passkey/delete-passkey", { id });
}

export async function newRecoveryCodes(password?: string): Promise<string[]> {
	const { codes } = await twoStepFetch<{ codes: string[] }>(
		"/two-step/recovery-codes",
		{ password }
	);
	return codes;
}
