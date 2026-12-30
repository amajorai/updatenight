/**
 * Which pages may be kept on a device for offline use.
 *
 * Next.js sends "Cache-Control: private, no-store" on every page of this app,
 * and the service worker never stores such an answer on its own. proxy.ts
 * sets the response header X-UN-Offline to 1 for the paths this file allows,
 * and the worker stores a page or RSC payload only with that marker, only in
 * the user scoped un-pages cache.
 *
 * The list fails closed: a path that is not listed here is not stored. A path
 * on the never-cache list of public/sw-config.js can never be allowed here, and
 * page-policy.test.ts pins that the two lists do not overlap.
 */

import { ADS_ENABLED } from "../ads-flag";

/** Response header set by proxy.ts. The worker reads it from the response only. */
export const OFFLINE_MARKER_HEADER = "X-UN-Offline";
export const OFFLINE_MARKER_VALUE = "1";

/** Allowed as this exact path only. */
export const OFFLINE_PAGE_EXACT: readonly string[] = ["/"];

const BASE_PAGE_PREFIXES: readonly string[] = [
	// Catalog and news.
	"/tools",
	"/skills",
	"/mcp",
	"/libraries",
	"/news",
	"/search",
	"/brands",
	"/publishers",
	"/pricing",
	// Community pages.
	"/directory",
	"/events",
	"/people",
	"/projects",
	"/talent",
	// The visitor's own lists. They are personal, which is why un-pages is
	// purged on every change of who is signed in.
	"/library",
	"/stacks/yours",
	// The offline page itself.
	"/offline",
];

/**
 * Allowed with everything below, matched on whole path segments. The
 * advertising plans only while they are on (ads-flag): off, /advertise is a
 * redirect, and a redirect is not a page to keep.
 */
export function offlinePagePrefixes(ads: boolean): readonly string[] {
	return [...BASE_PAGE_PREFIXES, ...(ads ? ["/advertise"] : [])];
}

/** The list in use, for the flag this build was made with. */
export const OFFLINE_PAGE_PREFIXES: readonly string[] =
	offlinePagePrefixes(ADS_ENABLED);

/**
 * Never allowed, whatever the lists above say. This repeats the page part of
 * the never-cache list of public/sw-config.js (the test compares the two), plus
 * every API and auth path of this origin.
 */
export const OFFLINE_PAGE_BLOCKED: readonly string[] = [
	"/admin",
	"/account",
	"/messages",
	"/settings",
	"/dashboard",
	"/org",
	"/device",
	"/success",
	"/dev",
	"/ai",
	"/api",
	"/login",
	"/signup",
];

/** A last path segment that marks a form which needs a connection. */
const BLOCKED_LAST_SEGMENTS: readonly string[] = ["claim", "onboard"];

/** A query parameter whose name holds one of these words is never stored. */
const SENSITIVE_QUERY_WORDS: readonly string[] = ["token", "code", "state"];

const REPEATED_SLASH_PATTERN = /\/{2,}/g;
const TRAILING_SLASH_PATTERN = /\/+$/;
/** Dot segments, backslashes, control characters or a second layer of encoding. */
const UNSAFE_PATH_PATTERN = /(?:^|\/)\.{1,2}(?:\/|$)|\\|%[0-9a-f]{2}|\p{Cc}/iu;

/** The same normal form as normalizePath in public/sw-rules.js. */
export function normalizeOfflinePath(pathname: string): string {
	let path = pathname;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		// Keep the raw path: it then fails the unsafe path check.
	}
	path = path.toLowerCase().replace(REPEATED_SLASH_PATTERN, "/");
	if (path.length > 1) {
		path = path.replace(TRAILING_SLASH_PATTERN, "");
	}
	return path || "/";
}

function matchesSegments(path: string, prefix: string): boolean {
	return path === prefix || path.startsWith(`${prefix}/`);
}

function hasSensitiveQuery(search: string): boolean {
	for (const name of new URLSearchParams(search).keys()) {
		const lower = name.toLowerCase();
		if (SENSITIVE_QUERY_WORDS.some((word) => lower.includes(word))) {
			return true;
		}
	}
	return false;
}

/**
 * True when the page at this path may be kept on a device. `search` is the
 * query string, with or without the leading question mark.
 */
export function isOfflinePage(pathname: string, search = ""): boolean {
	if (!pathname.startsWith("/")) {
		return false;
	}
	const path = normalizeOfflinePath(pathname);
	if (UNSAFE_PATH_PATTERN.test(path)) {
		return false;
	}
	if (OFFLINE_PAGE_BLOCKED.some((prefix) => matchesSegments(path, prefix))) {
		return false;
	}
	if (hasSensitiveQuery(search)) {
		return false;
	}
	const lastSegment = path.slice(path.lastIndexOf("/") + 1);
	if (BLOCKED_LAST_SEGMENTS.includes(lastSegment)) {
		return false;
	}
	return (
		OFFLINE_PAGE_EXACT.includes(path) ||
		OFFLINE_PAGE_PREFIXES.some((prefix) => matchesSegments(path, prefix))
	);
}
