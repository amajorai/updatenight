/**
 * Addresses of the newsletter. An email may only link to and load from
 * https addresses; anything else (a javascript: link in a stored row, a
 * picture on plain http) is dropped where it is read, so neither the
 * writer nor the template ever sees it.
 */
import { getComponentLibraryHref } from "@updatenight/types/component-library";
import {
	isLandingKind,
	LANDING_LIST_PATHS,
	type LandingKind,
} from "@updatenight/types/landings";

/** Plain http is allowed for this machine only, as config.ts allows it. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const WWW_RE = /^www\./;
const TRAILING_SLASHES_RE = /\/+$/;

/**
 * The address as an absolute https address, or null. An http address of
 * this machine passes too, so a local preview with a local site works.
 */
export function safeUrl(value: string | null | undefined): string | null {
	const text = value?.trim();
	if (!(text && URL.canParse(text))) {
		return null;
	}
	const url = new URL(text);
	const local = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
	if (!(url.protocol === "https:" || local)) {
		return null;
	}
	if (url.username || url.password) {
		return null;
	}
	return url.href;
}

/**
 * A picture the email may load: https only, even for a local preview, so
 * the stored issue never points a mail program at an insecure address.
 */
export function httpsImage(value: string | null | undefined): string | null {
	const url = safeUrl(value);
	return url?.startsWith("https://") ? url : null;
}

/** An outbound story link with `ref=updatenight`, as the news page adds it. */
export function withRef(url: string): string {
	const parsed = new URL(url);
	parsed.searchParams.set("ref", "updatenight");
	return parsed.href;
}

/** The page of an entry on the site, or null for a kind without one. */
export function entryPageUrl(
	siteUrl: string,
	entry: { kind: string; slug: string }
): string | null {
	const slug = encodeURIComponent(entry.slug);
	if (entry.kind === "component-library") {
		return safeUrl(`${siteUrl}${getComponentLibraryHref(entry.slug)}`);
	}
	if (isLandingKind(entry.kind)) {
		const kind: LandingKind = entry.kind;
		return safeUrl(`${siteUrl}${LANDING_LIST_PATHS[kind]}/${slug}`);
	}
	return null;
}

/**
 * The place of a story on the site. Stories have no page of their own; the
 * news page marks each with its id, as the site's feeds link to it.
 */
export function newsPageUrl(siteUrl: string, newsId: string): string | null {
	return safeUrl(`${siteUrl}/news#${encodeURIComponent(newsId)}`);
}

/**
 * One form of an address for comparing: host without "www.", path without
 * a trailing slash, lower case, no query. Two rows that point to the same
 * repository compare equal.
 */
export function urlKey(value: string | null | undefined): string | null {
	const text = value?.trim();
	if (!(text && URL.canParse(text))) {
		return null;
	}
	const url = new URL(text);
	const host = url.hostname.replace(WWW_RE, "").toLowerCase();
	const path = url.pathname.replace(TRAILING_SLASHES_RE, "").toLowerCase();
	return `${host}${path}`;
}

/** True when the address is on GitHub (a trending repository). */
export function isGithubUrl(value: string): boolean {
	return urlKey(value)?.startsWith("github.com/") ?? false;
}
