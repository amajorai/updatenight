/**
 * The one way the automatic scrape reads the web: every address, and every
 * redirect hop, passes the public URL guard and is fetched on a socket
 * pinned to the checked address (guarded-fetch.ts). Feeds can be added by
 * setting, so no request here trusts its address.
 */
import {
	type GuardedRequest,
	type GuardedResponse,
	type ResolveTarget,
	resolvePinnedTarget,
	type SendPinned,
	sendPinned,
} from "../bulk/guarded-fetch.ts";

export interface TextRequest {
	body?: string;
	headers?: Record<string, string>;
	maxBytes?: number;
	method?: "GET" | "POST";
	timeoutMs?: number;
}

export interface TextResponse {
	status: number;
	text: string;
	/** The address that answered, after redirects. */
	url: string;
}

/** Reads a public https address as text; never throws for an HTTP status. */
export type FetchText = (
	url: string,
	request?: TextRequest
) => Promise<TextResponse>;

const MAX_REDIRECTS = 4;
const DEFAULT_MAX_BYTES = 4 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 20_000;

/** A browser's identity: GitHub and YouTube answer a bot name with less. */
export const BROWSER_USER_AGENT =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export function createFetchText(
	seams: { resolve?: ResolveTarget; send?: SendPinned } = {}
): FetchText {
	const resolve = seams.resolve ?? resolvePinnedTarget;
	const send = seams.send ?? sendPinned;
	return async (url, request = {}) => {
		let address = url;
		let method = request.method ?? "GET";
		let body = request.body;
		for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
			const target = await resolve(address);
			const guarded: GuardedRequest = {
				method,
				headers: {
					"accept-language": "en-US,en;q=0.9",
					...(body ? { "content-type": "application/json" } : {}),
					...request.headers,
				},
				maxBytes: request.maxBytes ?? DEFAULT_MAX_BYTES,
				timeoutMs: request.timeoutMs ?? DEFAULT_TIMEOUT_MS,
				...(body ? { body: new TextEncoder().encode(body) } : {}),
			};
			const response: GuardedResponse = await send(target, guarded);
			const location = response.headers.location;
			if (!(REDIRECTS.has(response.status) && location)) {
				return {
					status: response.status,
					text: new TextDecoder().decode(response.body),
					url: response.url,
				};
			}
			address = new URL(location, target.url).href;
			// A 303, and by custom a 301 or 302, turns a POST into a GET.
			if (response.status !== 307 && response.status !== 308) {
				method = "GET";
				body = undefined;
			}
		}
		throw new Error(`More than ${MAX_REDIRECTS} redirects from ${url}`);
	};
}
