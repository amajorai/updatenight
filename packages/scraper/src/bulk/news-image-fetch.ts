/**
 * A bounded public fetch for bytes that are not HTML: the JSON of a post
 * and the picture of a story. `fetchPublicHtml` only takes HTML pages, so
 * this one repeats its shape and calls the same guard functions: every URL
 * and every redirect passes `assertPublicHttpsUrl`, the address the socket
 * connects to is checked again as an IP literal, and `pinnedLookup` keeps
 * the socket on that address.
 */
import type { LookupAddress } from "node:dns";
import { lookup as dnsLookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import {
	assertPublicHttpsUrl,
	PublicFetchError,
	pinnedLookup,
} from "../component-libraries.ts";
import { readCapped, readPart } from "./read-capped.ts";
import { readVideoShape } from "./video-shape.ts";

const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 10_000;
/** No new part of a video header is asked for after this. */
const SHAPE_TIMEOUT_MS = 15_000;
const BRACKETS_RE = /^\[|\]$/g;
const USER_AGENT = "UpdateNightBot/1.0 (+https://app.updatenight.com)";

export interface PublicBytes {
	bytes: Uint8Array;
	contentType: string;
	url: string;
}

export interface PublicBytesOptions {
	accept: string;
	/** Content types the answer may carry; anything else is refused. */
	contentType: RegExp;
	maxBytes: number;
}

/** Thrown when an answer is larger than the cap of the caller. */
export class TooLargeError extends Error {
	constructor() {
		super("The answer is larger than the size cap");
		this.name = "TooLargeError";
	}
}

async function resolvePinned(
	value: string
): Promise<{ address: LookupAddress; url: URL }> {
	const url = await assertPublicHttpsUrl(value);
	const host = url.hostname.replace(BRACKETS_RE, "");
	const family = isIP(host);
	if (family) {
		return { url, address: { address: host, family } };
	}
	let records: LookupAddress[];
	try {
		records = await dnsLookup(host, { all: true, verbatim: true });
	} catch {
		throw new PublicFetchError("Hostname could not be resolved", "dns");
	}
	const address = records[0];
	if (!address) {
		throw new PublicFetchError("Hostname could not be resolved", "dns");
	}
	// The answer may differ from the one the guard saw: check this address too.
	const literal =
		address.family === 6 ? `[${address.address}]` : address.address;
	await assertPublicHttpsUrl(`https://${literal}/`);
	return { url, address };
}

function requestOnce(
	url: URL,
	address: LookupAddress,
	headers: Record<string, string>
): Promise<IncomingMessage> {
	return new Promise((resolve, reject) => {
		const hostname = url.hostname.replace(BRACKETS_RE, "");
		const request = httpsRequest(
			url,
			{
				headers: { ...headers, "User-Agent": USER_AGENT },
				lookup: pinnedLookup(address),
				signal: AbortSignal.timeout(TIMEOUT_MS),
				...(isIP(hostname) ? {} : { servername: hostname }),
			},
			resolve
		);
		request.once("error", reject);
		request.end();
	});
}

function contentTypeOf(response: IncomingMessage): string {
	const header = response.headers["content-type"];
	return (Array.isArray(header) ? header[0] : header)?.trim() ?? "";
}

/** GET a public https URL, up to the answer that is not a redirect. */
async function openPublic(
	value: string,
	headers: Record<string, string>
): Promise<{ response: IncomingMessage; url: URL }> {
	let resolved = await resolvePinned(value);
	for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
		const response = await requestOnce(resolved.url, resolved.address, headers);
		const status = response.statusCode ?? 0;
		if (status >= 300 && status < 400) {
			const location = response.headers.location;
			response.destroy();
			if (!location || redirect === MAX_REDIRECTS) {
				throw new Error("Too many redirects");
			}
			resolved = await resolvePinned(new URL(location, resolved.url).href);
			continue;
		}
		if (status < 200 || status >= 300) {
			response.destroy();
			throw new PublicFetchError(`HTTP ${status}`, "http", status);
		}
		return { response, url: resolved.url };
	}
	throw new Error("Too many redirects");
}

/** GET a public https URL and read at most `maxBytes` of its body. */
export async function fetchPublicBytes(
	value: string,
	options: PublicBytesOptions
): Promise<PublicBytes> {
	const { response, url } = await openPublic(value, { Accept: options.accept });
	const contentType = contentTypeOf(response);
	if (!options.contentType.test(contentType)) {
		response.destroy();
		throw new PublicFetchError("Unexpected content type", "content-type");
	}
	const bytes = await readCapped(
		response,
		options.maxBytes,
		() => new TooLargeError()
	);
	return { bytes, contentType, url: url.href };
}

/** The size of a public video file, from the first bytes of its header. */
export function fetchVideoShape(value: string) {
	const until = Date.now() + SHAPE_TIMEOUT_MS;
	return readVideoShape(async (start, length) => {
		if (Date.now() > until) {
			return;
		}
		const { response } = await openPublic(value, {
			Accept: "video/*, application/vnd.apple.mpegurl, */*;q=0.5",
			Range: `bytes=${start}-${start + length - 1}`,
		});
		return await readPart(response, start, length);
	});
}
