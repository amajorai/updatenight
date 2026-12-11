/**
 * The public address of the web app, in one place for every runtime that can
 * import this package. It has no dependencies, so browser bundles, the phone
 * app and the server can all read it without loading the validated server
 * environment.
 *
 * The default is the address the web app answers on today. When the app
 * moves, the deployment sets the address (SITE_URL on the server,
 * NEXT_PUBLIC_SITE_URL in the web build) and nothing in the code changes.
 */
export const DEFAULT_SITE_URL = "https://app.updatenight.com";

/**
 * The public address of the docs, which other apps link to: they are pages of
 * the web app (/docs).
 */
export const DEFAULT_DOCS_URL = "https://app.updatenight.com/docs";

/** The server-side setting. packages/env/src/server.ts validates it at start. */
export const SITE_URL_ENV = "SITE_URL";

const TRAILING_SLASHES = /\/+$/;

/**
 * The site address without trailing slashes: the given value when it is set,
 * else the default. A blank value counts as not set.
 */
export function siteUrlFrom(value: string | null | undefined): string {
	const text = value?.trim();
	return (text || DEFAULT_SITE_URL).replace(TRAILING_SLASHES, "");
}

/**
 * The docs address without trailing slashes: the given value when it is set
 * (NEXT_PUBLIC_DOCS_URL), else the default. A blank value counts as not set.
 */
export function docsUrlFrom(value: string | null | undefined): string {
	const text = value?.trim();
	return (text || DEFAULT_DOCS_URL).replace(TRAILING_SLASHES, "");
}

/** The host name of a site address, for example for the analytics domain. */
export function siteHostOf(siteUrl: string): string {
	return new URL(siteUrl).host;
}

/**
 * The site address the server uses for links it builds (sitemaps, feeds,
 * emails, deal invites). Read on every call, so a changed setting applies
 * after a restart without a rebuild.
 */
export function serverSiteUrl(
	env: Record<string, string | undefined> = process.env
): string {
	return siteUrlFrom(env[SITE_URL_ENV]);
}
