import type {
	startAuthentication,
	startRegistration,
} from "@simplewebauthn/browser";
import { twoStepFetch } from "./api";

// The browser's side of passkeys: the server sends the question, the browser
// shows its own window (fingerprint, face, PIN or security key), and the
// answer goes back to the server. The library loads on first use.

type CreateOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
type AnswerOptions = Parameters<typeof startAuthentication>[0]["optionsJSON"];

const PASSKEY = "/auth/passkey";

/** False on the server and in a browser without passkeys. */
export function passkeysSupported(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof window.PublicKeyCredential === "function"
	);
}

/** Makes a passkey on this device and saves it for the signed-in account. */
export async function addPasskey(): Promise<void> {
	const name = deviceName(navigator.userAgent);
	const [optionsJSON, library] = await Promise.all([
		twoStepFetch<CreateOptions>(
			`${PASSKEY}/generate-register-options?name=${encodeURIComponent(name)}`
		),
		import("@simplewebauthn/browser"),
	]);
	const response = await library.startRegistration({ optionsJSON });
	await twoStepFetch(`${PASSKEY}/verify-registration`, { name, response });
}

/** Asks for a passkey; the answer to send to the server. */
export async function answerPasskey(): Promise<unknown> {
	const [optionsJSON, library] = await Promise.all([
		twoStepFetch<AnswerOptions>(`${PASSKEY}/generate-authenticate-options`),
		import("@simplewebauthn/browser"),
	]);
	return library.startAuthentication({ optionsJSON });
}

const DEVICES: readonly (readonly [RegExp, string])[] = [
	[/iPhone/, "iPhone"],
	[/iPad/, "iPad"],
	[/Android/, "Android phone"],
	[/Windows/, "Windows PC"],
	[/Macintosh/, "Mac"],
	[/Linux/, "Linux PC"],
];

/** A first name for a passkey made on this device: "Windows PC". */
export function deviceName(userAgent: string): string {
	return DEVICES.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "Passkey";
}

/** The browser's own passkey errors in plain words, by error name. */
const BROWSER_ERRORS: Readonly<Record<string, string>> = {
	InvalidStateError: "This device already has a passkey for your account.",
	NotAllowedError: "The passkey window was closed or ran out. Try again.",
	NotSupportedError: "This device cannot make a passkey for this site.",
	SecurityError: "This browser does not allow passkeys on this page.",
};

/** One line for anything that went wrong with a method or a check. */
export function twoStepErrorText(error: unknown): string {
	if (!(error instanceof Error)) {
		return "That did not work. Try again in a moment.";
	}
	// fetch says "Failed to fetch" and the like when there is no connection.
	return error instanceof TypeError
		? "The server could not be reached. Check your connection."
		: (BROWSER_ERRORS[error.name] ?? error.message);
}
