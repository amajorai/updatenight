import type { LookupAddress } from "node:dns";
import { lookup as dnsLookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

const MAX_HTML_BYTES = 2_000_000;
const MAX_REDIRECTS = 4;
const IPV4_MAPPED_RE = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/;
const IPV6_LINK_LOCAL_RE = /^fe[89ab]/;
const TRAILING_DOT_RE = /\.$/;
const HTML_CONTENT_TYPE_RE =
	/^text\/html(?:;|$)|^application\/xhtml\+xml(?:;|$)/i;

export interface PublicHtmlPage {
	html: string;
	url: string;
}

export interface ComponentLibraryNetwork {
	assertPublicHttpsUrl: typeof assertPublicHttpsUrl;
	fetchPublicHtml: typeof fetchPublicHtml;
}

/**
 * A public fetch failure the bulk pipeline can tell apart: an unresolvable
 * host or HTTP 404/410 means a dead link, other failures do not.
 */
export class PublicFetchError extends Error {
	readonly code: "content-type" | "dns" | "http" | "redirect";
	/** The redirect target, for a redirect the caller chose not to follow. */
	readonly location?: string;
	readonly status?: number;

	constructor(
		message: string,
		code: "content-type" | "dns" | "http" | "redirect",
		status?: number,
		location?: string
	) {
		super(message);
		this.name = "PublicFetchError";
		this.code = code;
		this.status = status;
		this.location = location;
	}
}

interface ResolvedPublicUrl {
	address: LookupAddress;
	url: URL;
}

function isPublicIpv4(address: string): boolean {
	const parts = address.split(".").map(Number);
	if (parts.length !== 4 || parts.some((part) => part < 0 || part > 255)) {
		return false;
	}
	const [first, second, third] = parts;
	if (first === undefined || second === undefined || third === undefined) {
		return false;
	}
	return !(
		first === 0 ||
		first === 10 ||
		first === 127 ||
		first >= 224 ||
		(first === 100 && second >= 64 && second <= 127) ||
		(first === 169 && second === 254) ||
		(first === 172 && second >= 16 && second <= 31) ||
		(first === 192 && second === 168) ||
		(first === 192 && second === 0 && (third === 0 || third === 2)) ||
		(first === 192 && second === 88 && third === 99) ||
		(first === 198 && (second === 18 || second === 19)) ||
		(first === 198 && second === 51 && third === 100) ||
		(first === 203 && second === 0 && third === 113)
	);
}

function isPublicIpAddress(address: string): boolean {
	if (isIP(address) === 4) {
		return isPublicIpv4(address);
	}
	if (isIP(address) !== 6) {
		return false;
	}

	const normalized = address.toLowerCase();
	const mappedIpv4 = IPV4_MAPPED_RE.exec(normalized)?.[1];
	if (mappedIpv4) {
		return isPublicIpv4(mappedIpv4);
	}
	if (
		normalized === "::" ||
		normalized === "::1" ||
		normalized.startsWith("fc") ||
		normalized.startsWith("fd") ||
		IPV6_LINK_LOCAL_RE.test(normalized) ||
		normalized.startsWith("ff") ||
		normalized.startsWith("2001:db8:") ||
		normalized.startsWith("2001:0:") ||
		normalized.startsWith("2002:")
	) {
		return false;
	}

	const firstHextet = Number.parseInt(normalized.split(":")[0] ?? "0", 16);
	return firstHextet >= 0x20_00 && firstHextet <= 0x3f_ff;
}

async function resolvePublicHttpsUrl(
	value: string
): Promise<ResolvedPublicUrl> {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error("Enter a valid HTTPS URL");
	}

	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		(url.port && url.port !== "443")
	) {
		throw new Error("Scrape URLs must use HTTPS on the standard port");
	}

	const hostname = url.hostname
		.replace(/^\[|\]$/g, "")
		.replace(TRAILING_DOT_RE, "");
	if (url.hostname.endsWith(".")) {
		url.hostname = url.hostname.slice(0, -1);
	}
	if (
		!hostname ||
		hostname === "localhost" ||
		hostname.endsWith(".localhost") ||
		hostname.endsWith(".local") ||
		hostname.endsWith(".internal") ||
		hostname.endsWith(".test")
	) {
		throw new Error("Scrape URLs must use a public hostname");
	}

	const ipVersion = isIP(hostname);
	let addresses: LookupAddress[];
	if (ipVersion) {
		if (!isPublicIpAddress(hostname)) {
			throw new Error("Scrape URLs cannot point to a private IP address");
		}
		addresses = [{ address: hostname, family: ipVersion }];
	} else {
		try {
			addresses = await dnsLookup(hostname, { all: true, verbatim: true });
		} catch {
			throw new PublicFetchError(
				"Scrape URL hostname could not be resolved",
				"dns"
			);
		}
		if (
			addresses.length === 0 ||
			addresses.some((record) => !isPublicIpAddress(record.address))
		) {
			throw new Error("Scrape URLs must resolve only to public IP addresses");
		}
	}

	url.hash = "";
	const address = addresses[0];
	if (!address) {
		throw new Error("Scrape URL hostname could not be resolved");
	}
	return { address, url };
}

type LookupCallback = (
	error: NodeJS.ErrnoException | null,
	address: string | LookupAddress[],
	family?: number
) => void;

/**
 * A socket lookup pinned to the address that passed the public check, so a
 * second DNS answer cannot point the request somewhere private. Bun asks
 * with `all: true` and then needs the list form; answering with a bare
 * address there fails every request with "Invalid IP address".
 */
export function pinnedLookup(address: LookupAddress) {
	return (
		_host: string,
		options: { all?: boolean } | undefined,
		callback: LookupCallback
	): void => {
		if (options?.all) {
			callback(null, [address]);
			return;
		}
		callback(null, address.address, address.family);
	};
}

export async function assertPublicHttpsUrl(value: string): Promise<URL> {
	return (await resolvePublicHttpsUrl(value)).url;
}

async function readBoundedBody(response: IncomingMessage): Promise<string> {
	const contentLength = Number(response.headers["content-length"]);
	if (Number.isFinite(contentLength) && contentLength > MAX_HTML_BYTES) {
		throw new Error("Component pages must be smaller than 2 MB");
	}
	const chunks: Uint8Array[] = [];
	let totalBytes = 0;
	for await (const chunk of response) {
		const bytes = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
		totalBytes += bytes.byteLength;
		if (totalBytes > MAX_HTML_BYTES) {
			response.destroy();
			throw new Error("Component pages must be smaller than 2 MB");
		}
		chunks.push(bytes);
	}

	const bytes = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
}

const HTML_ACCEPT = "text/html,application/xhtml+xml";

function requestPublicHtml(
	url: URL,
	address: LookupAddress,
	accept: string = HTML_ACCEPT,
	extraHeaders: Record<string, string> = {}
): Promise<IncomingMessage> {
	return new Promise((resolve, reject) => {
		const hostname = url.hostname.replace(/^\[|\]$/g, "");
		const request = httpsRequest(
			url,
			{
				headers: {
					...extraHeaders,
					Accept: accept,
					"User-Agent": "UpdateNightBot/1.0 (+https://app.updatenight.com)",
				},
				lookup: pinnedLookup(address),
				signal: AbortSignal.timeout(10_000),
				...(isIP(hostname) ? {} : { servername: hostname }),
			},
			resolve
		);
		request.once("error", reject);
		request.end();
	});
}

/** Options of one guarded request that is not a plain HTML page fetch. */
export interface PublicRequestOptions {
	accept?: string;
	/**
	 * Decides whether a redirect is followed. Returning false stops the
	 * request with a `redirect` error that carries the target. Default: every
	 * public HTTPS redirect is followed, as for HTML pages.
	 */
	allowRedirect?: (from: URL, to: URL) => boolean;
	/**
	 * Extra request headers for one host only, for example a token for
	 * api.github.com. They are sent only while the request URL is on
	 * `host`, never after a redirect to another host.
	 */
	hostHeaders?: { headers: Record<string, string>; host: string };
}

export interface PublicResponse {
	response: IncomingMessage;
	url: string;
}

/**
 * The guarded request path shared by every fetch here: public HTTPS only,
 * DNS pinned to the checked address, every redirect target checked again,
 * the same redirect cap. Answers with the open 2xx response; the caller
 * checks its content type and reads it with a bounded reader.
 */
export async function openPublicResponse(
	value: string,
	options: PublicRequestOptions = {}
): Promise<PublicResponse> {
	let resolved = await resolvePublicHttpsUrl(value);
	for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
		const extraHeaders =
			options.hostHeaders && resolved.url.hostname === options.hostHeaders.host
				? options.hostHeaders.headers
				: {};
		const response = await requestPublicHtml(
			resolved.url,
			resolved.address,
			options.accept ?? HTML_ACCEPT,
			extraHeaders
		);

		const statusCode = response.statusCode ?? 0;
		if (statusCode >= 300 && statusCode < 400) {
			const location = response.headers.location;
			response.destroy();
			if (!location || redirectCount === MAX_REDIRECTS) {
				throw new Error("Scrape URL exceeded the redirect limit");
			}
			const target = new URL(location, resolved.url);
			if (
				options.allowRedirect &&
				!options.allowRedirect(resolved.url, target)
			) {
				throw new PublicFetchError(
					`Redirect to ${target.origin}${target.pathname} was not followed`,
					"redirect",
					statusCode,
					target.href
				);
			}
			resolved = await resolvePublicHttpsUrl(target.href);
			continue;
		}

		if (statusCode < 200 || statusCode >= 300) {
			response.destroy();
			throw new PublicFetchError(
				`Component page returned HTTP ${statusCode}`,
				"http",
				statusCode
			);
		}
		return { response, url: resolved.url.href };
	}
	throw new Error("Scrape URL exceeded the redirect limit");
}

function responseContentTypes(response: IncomingMessage): string[] {
	const contentTypeHeader = response.headers["content-type"];
	const contentTypes: string[] = [];
	if (Array.isArray(contentTypeHeader)) {
		contentTypes.push(...contentTypeHeader);
	} else if (contentTypeHeader) {
		contentTypes.push(contentTypeHeader);
	}
	return contentTypes;
}

/**
 * An HTML page through the guarded path. `options` can stop redirects the
 * caller does not want to follow (the deals stage keeps to one host, so
 * robots.txt is checked for every host it reads).
 */
export async function fetchPublicHtml(
	value: string,
	options: PublicRequestOptions = {}
): Promise<PublicHtmlPage> {
	const { response, url } = await openPublicResponse(value, options);
	if (
		responseContentTypes(response).some(
			(contentType) => !HTML_CONTENT_TYPE_RE.test(contentType)
		)
	) {
		response.destroy();
		throw new PublicFetchError("Component pages must be HTML", "content-type");
	}
	return { html: await readBoundedBody(response), url };
}

export interface PublicTextPage {
	text: string;
	url: string;
}

/**
 * A JSON or XML document through the same guarded path as HTML pages. The
 * response must name one of `allowedContentTypes` (media type only, no
 * parameters), and the body has the same 2 MB cap.
 */
export async function fetchPublicText(
	value: string,
	allowedContentTypes: readonly string[],
	options: PublicRequestOptions = {}
): Promise<PublicTextPage> {
	const allowed = allowedContentTypes.map((type) => type.toLowerCase());
	const { response, url } = await openPublicResponse(value, {
		...options,
		accept: options.accept ?? allowed.join(","),
	});
	const contentTypes = responseContentTypes(response);
	const accepted =
		contentTypes.length > 0 &&
		contentTypes.every((contentType) =>
			allowed.includes((contentType.split(";")[0] ?? "").trim().toLowerCase())
		);
	if (!accepted) {
		response.destroy();
		throw new PublicFetchError(
			`Expected ${allowed.join(" or ")}`,
			"content-type"
		);
	}
	return { text: await readBoundedBody(response), url };
}
