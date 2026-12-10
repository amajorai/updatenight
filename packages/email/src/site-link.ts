/** The mark on every site link in our mails, so a visit from a mail is counted. */
const MAIL_REF = "ref=updatenight";

/**
 * A link to a page of the web app for a mail. `siteUrl` is the site address
 * the sender passes in (serverSiteUrl, packages/env/src/site.ts), without a
 * trailing slash; `path` starts with "/".
 */
export function siteLink(siteUrl: string, path = "/"): string {
	return `${siteUrl}${path}?${MAIL_REF}`;
}
