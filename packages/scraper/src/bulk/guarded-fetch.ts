/**
 * Guarded HTTPS requests for the covers stage: every URL passes the existing
 * public URL guard of component-libraries.ts, the socket is pinned to an
 * address that the same guard accepts (so a second DNS answer cannot point
 * it at localhost, the LAN or 169.254.x), redirects are checked hop by hop,
 * and bodies are size capped. Used for og:image and README image fetches
 * and by the browser route guard for every request a page makes.
 */
import type { LookupAddress } from "node:dns";
import { lookup as dnsLookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import {
	assertPublicHttpsUrl,
	pinnedLookup,
} from "../component-libraries-fetch.ts";
import { type ImageSize, imageSize } from "./covers-rules.ts";
import { readCapped } from "./read-capped.ts";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const IMAGE_TIMEOUT_MS = 15_000;
const BRACKETS_RE = /^\[|\]$/g;
const IMAGE_TYPE_RE = /^image\/(png|jpeg|jpg|gif|webp)(?:;|$)/i;
// The body is handed on already decoded, so these no longer describe it.
const DECODED_HEADERS = new Set([
	"content-encoding",
	"content-length",
	"transfer-encoding",
]);
const USER_AGENT =
	"Mozilla/5.0 (compatible; UpdateNightBot/1.0; +https://app.updatenight.com)";

export interface PinnedTarget {
	address: LookupAddress;
	url: URL;
}

export type ResolveTarget = (url: string) => Promise<PinnedTarget>;

function ipUrl(address: LookupAddress): string {
	return address.family === 6
		? `https://[${address.address}]/`
		: `https://${address.address}/`;
}

/**
 * Checks a URL with `assertPublicHttpsUrl` (https on port 443, a public host
 * name, every DNS answer public), then resolves it once more and checks each
 * address with the same guard, and returns the address to pin the socket to.
 */
export async function resolvePinnedTarget(
	value: string
): Promise<PinnedTarget> {
	const url = await assertPublicHttpsUrl(value);
	const host = url.hostname.replace(BRACKETS_RE, "");
	const family = isIP(host);
	if (family) {
		return { url, address: { address: host, family } };
	}
	const addresses = await dnsLookup(host, { all: true, verbatim: true });
	const address = addresses[0];
	if (!address) {
		throw new Error("Host name could not be resolved");
	}
	for (const record of addresses) {
		await assertPublicHttpsUrl(ipUrl(record));
	}
	return { url, address };
}

export interface GuardedRequest {
	/** Instead of gzip, deflate and br: "identity" for a range of the plain file. */
	acceptEncoding?: string;
	body?: Uint8Array;
	headers?: Record<string, string>;
	maxBytes: number;
	method?: string;
	timeoutMs: number;
}

export interface GuardedResponse {
	body: Uint8Array;
	/** Header values; repeated headers joined with ", " (set-cookie with a newline). */
	headers: Record<string, string>;
	status: number;
	url: string;
}

export type SendPinned = (
	target: PinnedTarget,
	request: GuardedRequest
) => Promise<GuardedResponse>;

function decode(
	body: Uint8Array,
	encoding: string | undefined,
	maxBytes: number
): Uint8Array {
	const value = (encoding ?? "").trim().toLowerCase();
	if (!value || value === "identity" || body.byteLength === 0) {
		return body;
	}
	const options = { maxOutputLength: maxBytes };
	if (value === "gzip" || value === "x-gzip") {
		return gunzipSync(body, options);
	}
	if (value === "deflate") {
		return inflateSync(body, options);
	}
	if (value === "br") {
		return brotliDecompressSync(body, options);
	}
	throw new Error(`Unsupported content encoding ${value}`);
}

function flattenHeaders(
	headers: IncomingMessage["headers"]
): Record<string, string> {
	const flat: Record<string, string> = {};
	for (const [name, value] of Object.entries(headers)) {
		if (value === undefined) {
			continue;
		}
		if (Array.isArray(value)) {
			flat[name] = value.join(name === "set-cookie" ? "\n" : ", ");
		} else {
			flat[name] = value;
		}
	}
	return flat;
}

/**
 * One HTTPS request on a socket pinned to `target.address`. Never follows a
 * redirect; the caller checks the next hop. The body is decompressed and
 * capped at `maxBytes` before and after decompression.
 */
export function sendPinned(
	target: PinnedTarget,
	request: GuardedRequest
): Promise<GuardedResponse> {
	return new Promise((resolve, reject) => {
		const hostname = target.url.hostname.replace(BRACKETS_RE, "");
		const headers: Record<string, string> = {
			"user-agent": USER_AGENT,
			...request.headers,
			"accept-encoding": request.acceptEncoding ?? "gzip, deflate, br",
		};
		if (request.body) {
			headers["content-length"] = String(request.body.byteLength);
		}
		const outgoing = httpsRequest(
			target.url,
			{
				method: request.method ?? "GET",
				headers,
				lookup: pinnedLookup(target.address),
				signal: AbortSignal.timeout(request.timeoutMs),
				...(isIP(hostname) ? {} : { servername: hostname }),
			},
			(response) => {
				readCapped(
					response,
					request.maxBytes,
					() => new Error(`Response larger than ${request.maxBytes} bytes`)
				)
					.then((raw) => {
						const flat = flattenHeaders(response.headers);
						const body = decode(
							raw,
							flat["content-encoding"],
							request.maxBytes
						);
						const decodedHeaders = Object.fromEntries(
							Object.entries(flat).filter(([key]) => !DECODED_HEADERS.has(key))
						);
						resolve({
							status: response.statusCode ?? 0,
							headers: decodedHeaders,
							body,
							url: target.url.href,
						});
					})
					.catch(reject);
			}
		);
		outgoing.once("error", reject);
		if (request.body) {
			outgoing.write(request.body);
		}
		outgoing.end();
	});
}

export interface ImageFetchDeps {
	resolve?: ResolveTarget;
	send?: SendPinned;
}

export interface FetchedImage {
	bytes: Uint8Array;
	contentType: string;
	size: ImageSize;
	url: string;
}

/**
 * Asks for an image through the guard: public hosts only, each redirect
 * checked again, at most four of them. Answers with the last response,
 * whatever its status.
 */
export async function requestPublicImage(
	value: string,
	request: GuardedRequest,
	deps: ImageFetchDeps = {}
): Promise<GuardedResponse> {
	const resolve = deps.resolve ?? resolvePinnedTarget;
	const send = deps.send ?? sendPinned;
	let target = await resolve(value);
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		const response = await send(target, request);
		if (response.status >= 300 && response.status < 400) {
			const location = response.headers.location;
			if (!location || hop === MAX_REDIRECTS) {
				throw new Error("Image redirect limit reached");
			}
			target = await resolve(new URL(location, target.url).href);
			continue;
		}
		return { ...response, url: target.url.href };
	}
	throw new Error("Image redirect limit reached");
}

/**
 * Fetches a PNG, JPEG, GIF or WebP image through the guard: public hosts
 * only, each redirect re-checked, at most 5 MB, an image content type, and a
 * header that parses as the image it claims to be. SVG is refused.
 */
export async function fetchPublicImage(
	value: string,
	deps: ImageFetchDeps = {}
): Promise<FetchedImage> {
	const response = await requestPublicImage(
		value,
		{
			headers: {
				accept: "image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.1",
			},
			maxBytes: MAX_IMAGE_BYTES,
			timeoutMs: IMAGE_TIMEOUT_MS,
		},
		deps
	);
	if (response.status < 200 || response.status >= 300) {
		throw new Error(`Image returned HTTP ${response.status}`);
	}
	const contentType = (response.headers["content-type"] ?? "").toLowerCase();
	if (!IMAGE_TYPE_RE.test(contentType)) {
		throw new Error(`Not a supported image type (${contentType || "none"})`);
	}
	const size = imageSize(response.body);
	if (!size) {
		throw new Error("Image header could not be read");
	}
	return {
		bytes: response.body,
		contentType: `image/${size.type}`,
		size,
		url: response.url,
	};
}
