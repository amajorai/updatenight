/**
 * Whether the picture at an address can be shown. The site's image optimizer
 * remembers only the pictures it could make: a dead one is asked for again on
 * every view and at every size. So a dead address must not be stored, and the
 * pictures command (pictures.ts) finds the ones that are.
 */
import { imageFileType } from "@updatenight/ai/image-bytes";
import { errorLine } from "../error-text.ts";
import {
	type GuardedResponse,
	type ImageFetchDeps,
	MAX_IMAGE_BYTES,
	requestPublicImage,
} from "./guarded-fetch.ts";

const CHECK_TIMEOUT_MS = 15_000;
/** Enough for the first bytes of every type imageFileType knows. */
const HEAD_RANGE = "bytes=0-63";
const GONE = new Set([404, 410]);
/** The certificate is for another name or too old: browsers refuse it too. */
const BAD_CERTIFICATE = new Set([
	"CERT_HAS_EXPIRED",
	"ERR_TLS_CERT_ALTNAME_INVALID",
]);

/**
 * dead: gone (404, 410), no PNG, JPEG, GIF, WebP or AVIF by its first bytes,
 * or behind a wrong certificate. unsure: anything that may pass, such as a
 * timeout, a 403, a limit, a server error or a host name that was not found.
 */
export interface PictureCheck {
	reason?: string;
	state: "dead" | "ok" | "unsure";
}

export type CheckPicture = (url: string) => Promise<PictureCheck>;

function ask(
	url: string,
	headers: Record<string, string>,
	deps: ImageFetchDeps
): Promise<GuardedResponse> {
	return requestPublicImage(
		url,
		{
			// A range counts the bytes that are sent, so they must be the plain file.
			acceptEncoding: "identity",
			headers: { accept: "image/*,*/*;q=0.1", ...headers },
			maxBytes: MAX_IMAGE_BYTES,
			timeoutMs: CHECK_TIMEOUT_MS,
		},
		deps
	);
}

/** Reads the first bytes of one picture. Never throws. */
export async function checkPicture(
	url: string,
	deps: ImageFetchDeps = {}
): Promise<PictureCheck> {
	try {
		let response = await ask(url, { range: HEAD_RANGE }, deps);
		if (response.status === 416) {
			// An empty file has no first bytes to send.
			response = await ask(url, {}, deps);
		}
		const { body, headers, status } = response;
		if (GONE.has(status)) {
			return { state: "dead", reason: `HTTP ${status}` };
		}
		if (status !== 200 && status !== 206) {
			return { state: "unsure", reason: `HTTP ${status}` };
		}
		if (imageFileType(body)) {
			return { state: "ok" };
		}
		const what =
			body.byteLength === 0
				? "empty file"
				: `not a picture, sent as ${headers["content-type"] ?? "no type"}`;
		return { state: "dead", reason: what };
	} catch (error) {
		const code = (error as { code?: unknown } | null)?.code;
		return {
			state: BAD_CERTIFICATE.has(String(code)) ? "dead" : "unsure",
			reason: errorLine(error, 120),
		};
	}
}

/** `check` that asks for each address once. */
export function rememberChecks(check: CheckPicture): CheckPicture {
	const known = new Map<string, Promise<PictureCheck>>();
	return (url) => {
		const found = known.get(url) ?? check(url);
		known.set(url, found);
		return found;
	};
}

export async function isDeadPicture(url: string): Promise<boolean> {
	return (await checkPicture(url)).state === "dead";
}

/** isDeadPicture for one run: each address is asked for once. */
export function deadPictureChecker(
	check: CheckPicture = (url) => checkPicture(url)
): (url: string) => Promise<boolean> {
	const remembered = rememberChecks(check);
	return async (url) => (await remembered(url)).state === "dead";
}
