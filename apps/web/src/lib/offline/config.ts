/**
 * Names shared by the page code and public/sw-config.js. The worker is plain
 * JavaScript without imports, so it repeats these values; config.test.ts
 * compares the two.
 */
export const SW_VERSION = "v1";
export const SW_PATH = "/sw.js";
export const CACHE_PREFIX = "un-";
export const PAGES_CACHE = `${CACHE_PREFIX}pages-${SW_VERSION}`;
export const DATA_CACHE = `${CACHE_PREFIX}data-${SW_VERSION}`;
/** Caches that may hold content of one visitor. Purged on sign-in and sign-out. */
export const USER_CACHES: readonly string[] = [PAGES_CACHE, DATA_CACHE];
export const OFFLINE_PATH = "/offline";
export const HEADER_CACHED_AT = "x-un-cached-at";
export const HEADER_TITLE = "x-un-title";

/** IndexedDB database of saves made while offline. Bound to one visitor. */
export const OUTBOX_DATABASE = "un-outbox";
/** IndexedDB database of the public catalog copy. Survives sign-out. */
export const CATALOG_DATABASE = "un-catalog";

/** Name of the kill switch. Offline support is off when it is "0". */
export const OFFLINE_SWITCH = "NEXT_PUBLIC_OFFLINE";

export function isOfflineSwitchedOff(
	value: string | null | undefined
): boolean {
	return value === "0";
}

/**
 * The origin of the API host, or null when the value is not a URL. The worker
 * checks it again (https, or http on this computer) before it trusts it.
 */
export function apiOriginOf(value: string | null | undefined): string | null {
	if (!value) {
		return null;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:"
			? url.origin
			: null;
	} catch {
		return null;
	}
}

/** The registration URL. The worker cannot read NEXT_PUBLIC_* values itself. */
export function serviceWorkerUrl(apiUrl: string | null | undefined): string {
	const origin = apiOriginOf(apiUrl);
	return origin ? `${SW_PATH}?api=${encodeURIComponent(origin)}` : SW_PATH;
}

/**
 * The worker runs only in a production build, with the kill switch not set,
 * in a browser that has service workers.
 */
export function shouldRegister(input: {
	enabled: boolean;
	hasServiceWorker: boolean;
	nodeEnv: string | undefined;
}): boolean {
	return (
		input.enabled && input.hasServiceWorker && input.nodeEnv === "production"
	);
}
