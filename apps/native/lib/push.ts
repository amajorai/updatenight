/**
 * The parts of the phone alerts that need no phone: where a tap on a notice
 * goes and what the app keeps about itself. The parts that ask the phone are
 * in lib/phone-push.ts.
 */

/** The Android channel; the server names it in every send (alerts/phone.ts). */
export const PUSH_CHANNEL_ID = "alerts";

/** The key this phone's registration is kept under. */
export const PUSH_DEVICE_KEY = "updatenight_push";

const POST_PATH = /^\/posts\/([^/?#]+)$/;
const SITE_PATH =
	/^\/(?:people\/[^/?#]+(?:\/followers)?|jobs\/[^/?#]+|newsletter\/[^/?#]+)$/;

/** A screen of the app, or a page of the site the app has no screen for. */
export type PushTarget =
	| { kind: "screen"; href: string }
	| { kind: "site"; path: string };

/**
 * Where a tap on a notice goes. The server sends the path on the web app;
 * null for a path no alert has, and then the app just opens.
 */
export function pushTarget(url: unknown): PushTarget | null {
	if (typeof url !== "string") {
		return null;
	}
	const post = POST_PATH.exec(url)?.[1];
	if (post) {
		return { kind: "screen", href: `/post/${post}` };
	}
	return SITE_PATH.test(url) ? { kind: "site", path: url } : null;
}

/** Which account this phone gets alerts for, and under which token. */
export interface PushDevice {
	token: string;
	userId: string;
}

/** Reads the stored registration; null for anything else. */
export function parsePushDevice(
	value: string | null | undefined,
): PushDevice | null {
	try {
		const stored = JSON.parse(value ?? "null") as Partial<PushDevice> | null;
		if (
			typeof stored?.token === "string" &&
			typeof stored.userId === "string"
		) {
			return { token: stored.token, userId: stored.userId };
		}
	} catch {
		// Not one of ours.
	}
	return null;
}
