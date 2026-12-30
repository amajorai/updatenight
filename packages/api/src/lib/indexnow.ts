/**
 * IndexNow: tells Bing, Yandex, Seznam and other IndexNow engines that a
 * public page is new or changed, so they crawl it soon. Off unless both
 * INDEXNOW_ENABLED=true and INDEXNOW_KEY (8 to 128 letters, digits or
 * dashes) are set. The web host serves the key at /indexnow-key.txt from the
 * same INDEXNOW_KEY. A ping never throws and never blocks a response.
 */

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
/** Where the web host serves the key (app/indexnow-key.txt). */
export const INDEXNOW_KEY_PATH = "/indexnow-key.txt";
/** A ping that gets no answer is given up after this. */
const PING_TIMEOUT_MS = 10_000;
/** IndexNow takes at most 10,000 URLs a request. */
export const INDEXNOW_MAX_URLS = 10_000;

const KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/;

type Env = Record<string, string | undefined>;

/** The key when IndexNow is switched on and the key is valid, else null. */
export function indexNowKey(env: Env = process.env): string | null {
	if (env.INDEXNOW_ENABLED !== "true") {
		return null;
	}
	const key = env.INDEXNOW_KEY?.trim();
	return key && KEY_PATTERN.test(key) ? key : null;
}

export type IndexNowFetcher = (
	url: string,
	init: {
		body: string;
		headers: Record<string, string>;
		method: "POST";
		signal: AbortSignal;
	}
) => Promise<{ ok: boolean; status: number }>;

export interface PingOptions {
	env?: Env;
	fetcher?: IndexNowFetcher;
	/** Public origin of the web app, without a trailing slash. */
	siteUrl: string;
}

export type PingResult =
	| { sent: number; status: number }
	| { skipped: "disabled" | "error" | "no-urls" };

/** Unique absolute URLs on the site's own host, capped at the IndexNow limit. */
export function indexNowUrls(
	urls: readonly string[],
	siteUrl: string
): string[] {
	let host: string;
	try {
		host = new URL(siteUrl).host;
	} catch {
		return [];
	}
	const unique = new Set<string>();
	for (const url of urls) {
		try {
			const parsed = new URL(url);
			if (parsed.host === host && parsed.protocol === "https:") {
				unique.add(parsed.toString());
			}
		} catch {
			// not a URL: skipped
		}
	}
	return [...unique].slice(0, INDEXNOW_MAX_URLS);
}

/**
 * Send the URLs to IndexNow. Does nothing (no request at all) while IndexNow
 * is off. The answer is logged, never the key; errors are never thrown.
 */
export async function pingIndexNow(
	urls: readonly string[],
	options: PingOptions
): Promise<PingResult> {
	const key = indexNowKey(options.env);
	if (!key) {
		return { skipped: "disabled" };
	}
	const urlList = indexNowUrls(urls, options.siteUrl);
	if (urlList.length === 0) {
		return { skipped: "no-urls" };
	}
	const fetcher: IndexNowFetcher = options.fetcher ?? fetch;
	try {
		const response = await fetcher(INDEXNOW_ENDPOINT, {
			method: "POST",
			headers: { "content-type": "application/json; charset=utf-8" },
			body: JSON.stringify({
				host: new URL(options.siteUrl).host,
				key,
				keyLocation: `${options.siteUrl}${INDEXNOW_KEY_PATH}`,
				urlList,
			}),
			signal: AbortSignal.timeout(PING_TIMEOUT_MS),
		});
		const line = `[indexnow] ${urlList.length} URLs sent, answered ${response.status}`;
		if (response.ok) {
			console.log(line);
		} else {
			console.error(line);
		}
		return { sent: urlList.length, status: response.status };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(`[indexnow] ping failed: ${message}`);
		return { skipped: "error" };
	}
}
