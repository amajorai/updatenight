// The one place a carousel reads a picture from the network. The pipeline
// calls loadImage for every cover, logo and news picture before it renders,
// and passes the result to the slides. A slide draws data URLs only, so a
// slow or broken host can never delay or break a render: the slide draws
// its fallback instead.

import type { ImageData } from "./types";

const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const DEFAULT_MAX_BYTES = 4_000_000;
const DEFAULT_TIMEOUT_MS = 5000;
const IP_ADDRESS = /^(\d{1,3}\.){3}\d{1,3}$|:/;

export interface LoadImageOptions {
	/** Only these hosts may serve the picture. Any public host when empty. */
	hosts?: string[];
	maxBytes?: number;
	timeoutMs?: number;
}

/** An https address of a named public host, not an IP or a local name. */
function allowed(url: URL, hosts: string[] | undefined): boolean {
	const host = url.hostname.toLowerCase();
	if (url.protocol !== "https:" || url.username || url.password) {
		return false;
	}
	if (
		IP_ADDRESS.test(host) ||
		!host.includes(".") ||
		host.endsWith(".local") ||
		host.endsWith(".internal") ||
		host.endsWith(".localhost")
	) {
		return false;
	}
	return !hosts?.length || hosts.includes(host);
}

async function readCapped(
	res: Response,
	maxBytes: number
): Promise<Buffer | undefined> {
	const declared = Number(res.headers.get("content-length") ?? 0);
	if (declared > maxBytes || !res.body) {
		return;
	}
	const chunks: Uint8Array[] = [];
	let total = 0;
	for await (const chunk of res.body) {
		total += chunk.byteLength;
		if (total > maxBytes) {
			return;
		}
		chunks.push(chunk);
	}
	return total > 0 ? Buffer.concat(chunks) : undefined;
}

/**
 * Fetch a picture and return it as a data URL, or nothing when the address
 * is missing or not allowed, the host is slow, the answer is not a picture
 * or it is too large. It never throws.
 */
export async function loadImage(
	url: string | null | undefined,
	options: LoadImageOptions = {}
): Promise<ImageData | undefined> {
	if (!url) {
		return;
	}
	const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
	try {
		const target = new URL(url);
		if (!allowed(target, options.hosts)) {
			return;
		}
		const res = await fetch(target, {
			signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
		});
		// A redirect may only end on an allowed address too.
		if (!allowed(new URL(res.url || target.toString()), options.hosts)) {
			return;
		}
		const type = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
		if (!(res.ok && TYPES.includes(type))) {
			return;
		}
		const bytes = await readCapped(res, maxBytes);
		if (!bytes) {
			return;
		}
		return `data:${type};base64,${bytes.toString("base64")}`;
	} catch {
		return;
	}
}
