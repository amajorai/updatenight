/** The ways the app can take a second step. A passkey belongs to the website. */
export type SecondStepMethod = "app" | "recovery";

/** How many digits an authenticator app shows. */
export const APP_CODE_LENGTH = 6;
/** The shortest recovery code the server takes. */
const MIN_RECOVERY_CODE = 6;
const NOT_DIGITS = /\D/g;

/** What a refused code reads as, by the code of the server's answer. */
const REFUSALS: ReadonlyMap<string | undefined, string> = new Map([
	[
		"ACCOUNT_TEMPORARILY_LOCKED",
		"Too many wrong codes. Wait 15 minutes, then try again.",
	],
	[
		"INVALID_BACKUP_CODE",
		"That recovery code is not right or was used before.",
	],
	["INVALID_CODE", "That code is not right. Check the app and try again."],
	["INVALID_TWO_FACTOR_COOKIE", "That took too long. Start again."],
	["TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE", "Too many wrong codes. Start again."],
]);

/**
 * Whether the server took the password but still wants the second step. It
 * answers that as a success, without a session.
 */
export function needsSecondStep(answer: unknown): boolean {
	return (
		typeof answer === "object" &&
		answer !== null &&
		(answer as { twoFactorRedirect?: unknown }).twoFactorRedirect === true
	);
}

/** The typed text as a code. Authenticator apps show theirs as "123 456". */
export function typedCode(method: SecondStepMethod, text: string): string {
	return method === "app"
		? text.replace(NOT_DIGITS, "").slice(0, APP_CODE_LENGTH)
		: text.trim();
}

/** Whether a code is long enough to send. */
export function isWholeCode(method: SecondStepMethod, code: string): boolean {
	return (
		code.length >= (method === "app" ? APP_CODE_LENGTH : MIN_RECOVERY_CODE)
	);
}

/** The server's refusal of a code, in plain words. */
export function secondStepWords(error: {
	code?: string;
	message?: string;
	status?: number;
}): string {
	const words = REFUSALS.get(error.code);
	if (words) {
		return words;
	}
	if (error.status === 429) {
		return "Too many tries. Please wait a minute and try again.";
	}
	return error.message || "That did not work. Try again in a moment.";
}
