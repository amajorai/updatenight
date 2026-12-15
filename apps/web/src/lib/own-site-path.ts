/**
 * Our own sites, whose pages are pages of this app: updatenight.com, its
 * www and app names (both send every address here) and the old docs host.
 * The API host is left out: it serves data, not pages.
 */
const OWN_HOST_RE = /^(?:www\.|app\.)?updatenight\.com$/;
const OLD_DOCS_HOST = "docs.updatenight.com";
const DOCS_PATH_RE = /^\/docs(?:[/?#]|$)/;

/**
 * The address on this app for a link to one of our own sites ("/tools/x"),
 * else null. Such a link stays in the same tab, under the same session, like
 * any other link inside the app; only other sites open a new tab. `siteHost`
 * is this deployment's own host, for a copy that runs under another name.
 */
export function ownSitePath(href: string, siteHost?: string): string | null {
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		return null;
	}
	const host = url.host.toLowerCase();
	const path = `${url.pathname}${url.search}${url.hash}`;
	if (host === OLD_DOCS_HOST) {
		// The old docs host sends its own pages to /docs (legacy-redirects.ts).
		return DOCS_PATH_RE.test(url.pathname) ? path : "/docs";
	}
	const own =
		OWN_HOST_RE.test(host) ||
		(siteHost !== undefined && host === siteHost.toLowerCase());
	return own ? path : null;
}
