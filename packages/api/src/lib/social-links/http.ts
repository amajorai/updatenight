import {
	type ResolveTarget,
	resolvePinnedTarget,
	type SendPinned,
	sendPinned,
} from "@updatenight/scraper/guarded-fetch";

/**
 * Requests to Bluesky and to a member's Mastodon server. The host is the
 * member's word, so every request takes the guarded fetch: https only, public
 * addresses only, the socket pinned to the checked address, and no redirect
 * followed.
 */

const TIMEOUT_MS = 15_000;
const MAX_ANSWER_BYTES = 1024 * 1024;
// No token, name or address is near this long; more is not worth saving.
const MAX_FIELD = 8192;

// Failures from before the request left: nothing can have happened there.
const NOT_SENT_CODES = new Set([
	"CERT_HAS_EXPIRED",
	"DEPTH_ZERO_SELF_SIGNED_CERT",
	"EAI_AGAIN",
	"ECONNREFUSED",
	"EHOSTUNREACH",
	"ENETUNREACH",
	"ENOTFOUND",
	"ERR_TLS_CERT_ALTNAME_INVALID",
	"SELF_SIGNED_CERT_IN_CHAIN",
	"UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

/** No usable answer came. `sent` is false when the request never left. */
export class NoAnswerError extends Error {
	readonly sent: boolean;

	constructor(sent: boolean) {
		super(sent ? "No answer came back" : "The server could not be reached");
		this.name = "NoAnswerError";
		this.sent = sent;
	}
}

export interface SocialAnswer {
	/** The parsed answer, or null when it is not JSON. */
	json: unknown;
	status: number;
}

export interface SocialRequest {
	form?: Record<string, string>;
	headers?: Record<string, string>;
	json?: unknown;
	method?: "GET" | "POST";
}

export type SocialFetch = (
	url: string,
	request?: SocialRequest
) => Promise<SocialAnswer>;

function bodyOf(request: SocialRequest): {
	body?: Uint8Array;
	type?: string;
} {
	const encoder = new TextEncoder();
	if (request.form) {
		return {
			body: encoder.encode(new URLSearchParams(request.form).toString()),
			type: "application/x-www-form-urlencoded",
		};
	}
	if (request.json !== undefined) {
		return {
			body: encoder.encode(JSON.stringify(request.json)),
			type: "application/json",
		};
	}
	return {};
}

function parsed(body: Uint8Array): unknown {
	try {
		return JSON.parse(new TextDecoder().decode(body));
	} catch {
		return null;
	}
}

export function createSocialFetch(
	deps: { resolve?: ResolveTarget; send?: SendPinned } = {}
): SocialFetch {
	const resolve = deps.resolve ?? resolvePinnedTarget;
	const send = deps.send ?? sendPinned;
	return async (url, request = {}) => {
		const target = await resolve(url).catch(() => {
			throw new NoAnswerError(false);
		});
		const { body, type } = bodyOf(request);
		try {
			const answer = await send(target, {
				...(body && { body }),
				headers: {
					accept: "application/json",
					...(type && { "content-type": type }),
					...request.headers,
				},
				maxBytes: MAX_ANSWER_BYTES,
				method: request.method ?? "GET",
				timeoutMs: TIMEOUT_MS,
			});
			return { json: parsed(answer.body), status: answer.status };
		} catch (error) {
			const code = (error as { code?: unknown } | null)?.code;
			throw new NoAnswerError(
				!(typeof code === "string" && NOT_SENT_CODES.has(code))
			);
		}
	};
}

export const socialFetch: SocialFetch = createSocialFetch();

/** A text field of a JSON answer, or null when it is missing or huge. */
export function textField(json: unknown, name: string): string | null {
	const value = (json as Record<string, unknown> | null)?.[name];
	return typeof value === "string" && value !== "" && value.length <= MAX_FIELD
		? value
		: null;
}

/** An https address, or null. */
export function httpsUrl(value: string | null): URL | null {
	try {
		const url = new URL(value ?? "");
		return url.protocol === "https:" ? url : null;
	} catch {
		return null;
	}
}
