/**
 * The page reader outreach uses for every public page: the SSRF-safe
 * guarded fetch (public HTTPS only, DNS pinned, 2 MB cap) behind the
 * robots.txt-polite fetcher with per-host spacing. One reader serves one
 * run; a page read twice in that run is fetched once.
 */
import { createPoliteFetcher } from "../bulk/deals-fetch.ts";
import {
	fetchPublicHtml,
	fetchPublicText,
} from "../component-libraries-fetch.ts";
import type { PageReader } from "./checks.ts";

const MAX_CACHED_PAGES = 200;

export function createOutreachPageReader(): PageReader {
	const fetcher = createPoliteFetcher({
		network: { fetchHtml: fetchPublicHtml, fetchText: fetchPublicText },
	});
	const cache = new Map<string, Promise<string>>();
	return {
		read(url: string): Promise<string> {
			const cached = cache.get(url);
			if (cached) {
				return cached;
			}
			const pending = fetcher.fetchPage(url).then((page) => page.html);
			if (cache.size >= MAX_CACHED_PAGES) {
				cache.clear();
			}
			cache.set(url, pending);
			pending.catch(() => cache.delete(url));
			return pending;
		},
	};
}

/** Reads one PEM certificate (SNS signing certificates) through the guard. */
export async function fetchPemCertificate(url: string): Promise<string> {
	const document = await fetchPublicText(url, [
		"application/x-pem-file",
		"application/x-x509-ca-cert",
		"application/pkix-cert",
		"text/plain",
		"binary/octet-stream",
		"application/octet-stream",
	]);
	return document.text;
}

/** Opens an SNS SubscribeURL (already checked to be an SNS host) to confirm. */
export async function confirmSnsSubscription(url: string): Promise<void> {
	await fetchPublicText(url, ["text/xml", "application/xml"]);
}
