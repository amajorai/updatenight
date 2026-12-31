import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { isBusyStatus, UnreadError } from "./unread-error.ts";

const forbidden = new BlockList();
for (const [address, prefix] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.0.2.0", 24],
	["192.168.0.0", 16],
	["192.88.99.0", 24],
	["198.18.0.0", 15],
	["198.51.100.0", 24],
	["203.0.113.0", 24],
	["224.0.0.0", 4],
	["240.0.0.0", 4],
] as const) {
	forbidden.addSubnet(address, prefix, "ipv4");
}
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
forbidden.addSubnet("2001::", 23, "ipv6");
forbidden.addSubnet("2001:db8::", 32, "ipv6");
forbidden.addSubnet("2002::", 16, "ipv6");
forbidden.addSubnet("3fff::", 20, "ipv6");

export function publicAddress(address: string): boolean {
	const family = isIP(address);
	return family === 4
		? !forbidden.check(address, "ipv4")
		: family === 6 &&
				publicV6.check(address, "ipv6") &&
				!forbidden.check(address, "ipv6");
}

async function lookupBeforeDeadline(hostname: string, deadline: number) {
	let timeout: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			lookup(hostname, { all: true }),
			new Promise<never>((_, reject) => {
				timeout = setTimeout(
					() => reject(new UnreadError("Preview timeout")),
					Math.max(0, deadline - Date.now())
				);
			}),
		]);
	} finally {
		clearTimeout(timeout);
	}
}

export interface PreviewOptions {
	/** Content types the answer may have; HTML when not given. */
	accept?: readonly string[];
	/** Each host on the way, redirects too, must pass when given. */
	allowHost?: (hostname: string) => boolean;
}

/** Why an answer is no page we can read, or null when it is one. */
function refusal(
	status: number,
	response: IncomingMessage,
	accept: readonly string[]
): Error | null {
	const message = "Not an HTML preview";
	if (isBusyStatus(status)) {
		return new UnreadError(message);
	}
	const type = (response.headers["content-type"] ?? "").toLowerCase();
	const readable =
		status >= 200 &&
		status < 300 &&
		accept.some((wanted) => type.startsWith(wanted));
	return readable ? null : new Error(message);
}

export async function fetchPreview(
	value: string,
	options: PreviewOptions = {}
): Promise<string> {
	const accept = options.accept ?? ["text/html"];
	if (value.length > 2048) {
		throw new Error("Preview URL too long");
	}
	let url = new URL(value);
	const deadline = Date.now() + 8000;
	for (let redirect = 0; redirect <= 3; redirect++) {
		if (
			!["http:", "https:"].includes(url.protocol) ||
			url.username ||
			url.password
		) {
			throw new Error("Invalid preview URL");
		}
		const hostname = url.hostname.replace(/^\[|\]$/g, "");
		if (options.allowHost && !options.allowHost(hostname.toLowerCase())) {
			throw new Error("Preview destination is not allowed");
		}
		const addresses = isIP(hostname)
			? [{ address: hostname, family: isIP(hostname) }]
			: await lookupBeforeDeadline(hostname, deadline);
		if (
			!addresses.length ||
			addresses.some((record) => !publicAddress(record.address))
		) {
			throw new Error("Preview destination is not public");
		}
		const address = addresses[0];
		if (!address) {
			throw new Error("Preview destination is not public");
		}
		const response = await new Promise<{ html?: string; location?: string }>(
			(resolvePromise, rejectPromise) => {
				let timeout: ReturnType<typeof setTimeout>;
				const resolve = (value: { html?: string; location?: string }) => {
					clearTimeout(timeout);
					resolvePromise(value);
				};
				const reject = (error: unknown) => {
					clearTimeout(timeout);
					rejectPromise(error);
				};
				// Pin the validated address while preserving the original TLS server name.
				const remaining = deadline - Date.now();
				if (remaining <= 0) {
					reject(new UnreadError("Preview timeout"));
					return;
				}
				const request = (
					url.protocol === "https:" ? httpsRequest : httpRequest
				)(
					url,
					{
						headers: {
							"User-Agent": "UpdateNight/1.0",
							Accept: accept.join(", "),
						},
						family: address.family,
						lookup: (_host, _options, callback) =>
							callback(null, address.address, address.family),
					},
					(response) => {
						const status = response.statusCode ?? 500;
						if ([301, 302, 303, 307, 308].includes(status)) {
							const location = response.headers.location;
							response.destroy();
							if (location) {
								resolve({ location });
							} else {
								reject(new Error("Invalid preview redirect"));
							}
							return;
						}
						const refused = refusal(status, response, accept);
						if (refused) {
							response.destroy();
							reject(refused);
							return;
						}
						const maxBytes = 256 * 1024;
						if (Number(response.headers["content-length"] ?? 0) > maxBytes) {
							response.destroy();
							reject(new Error("Preview too large"));
							return;
						}
						const chunks: Buffer[] = [];
						let bytes = 0;
						response.on("data", (chunk: Buffer) => {
							bytes += chunk.length;
							if (bytes > maxBytes) {
								request.destroy();
								reject(new Error("Preview too large"));
								return;
							}
							chunks.push(chunk);
						});
						response.on("end", () =>
							resolve({ html: Buffer.concat(chunks).toString("utf8") })
						);
						response.on("error", reject);
					}
				);
				timeout = setTimeout(() => {
					request.destroy();
					reject(new UnreadError("Preview timeout"));
				}, remaining);
				request.on("error", reject);
				request.end();
			}
		);
		if (response.html !== undefined) {
			return response.html;
		}
		if (!response.location) {
			throw new Error("Invalid preview redirect");
		}
		url = new URL(response.location, url);
	}
	throw new Error("Too many preview redirects");
}

export function previewMetadata(
	baseUrl: string,
	values: {
		ogTitle?: string | null;
		ogDescription?: string | null;
		ogImage?: string | null;
	}
) {
	let ogImage: string | null = null;
	if (values.ogImage && values.ogImage.length <= 2048) {
		try {
			const image = new URL(values.ogImage, baseUrl);
			if (
				["http:", "https:"].includes(image.protocol) &&
				!image.username &&
				!image.password &&
				image.href.length <= 2048
			) {
				ogImage = image.href;
			}
		} catch {
			/* Optional malformed metadata is omitted from a preview. */
		}
	}
	return {
		ogTitle: values.ogTitle?.trim().slice(0, 300) || null,
		ogDescription: values.ogDescription?.trim().slice(0, 2000) || null,
		ogImage,
	};
}
