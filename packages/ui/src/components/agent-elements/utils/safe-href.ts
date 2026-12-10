const SAFE_HREF_RE = /^(https:\/\/|mailto:|\/(?!\/)|#)/i;

/**
 * Links in chat answers: https, mail, and paths on this site. Anything else
 * (javascript:, data:, http:, //other-host) shows as plain text.
 */
export function isSafeHref(href: string): boolean {
	return SAFE_HREF_RE.test(href.trim());
}
