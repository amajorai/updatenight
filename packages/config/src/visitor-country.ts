/**
 * The country a visitor comes from, as two letters, and nothing finer. Our
 * proxy works it out from the network address (Cloudflare's CF-IPCountry).
 *
 * The web server sends counts to the API for its visitors, and the proxy in
 * front of the API then sees the web server. So the web server always names
 * the visitor's country itself, also when it is not known. A visitor can
 * write this header, but it only says something about their own one view.
 */

export const VISITOR_COUNTRY_HEADER = "x-visitor-country";

const PROXY_HEADER = "cf-ipcountry";
/** What the proxy says when it does not know. */
const UNKNOWN = "XX";
const COUNTRY_RE = /^[A-Z]{2}$/;

interface HeaderReader {
	get(name: string): string | null;
}

function countryOf(value: string | null): string | null {
	const code = value?.trim().toUpperCase() ?? "";
	return COUNTRY_RE.test(code) && code !== UNKNOWN ? code : null;
}

/** What the web server puts in VISITOR_COUNTRY_HEADER for a visitor. */
export function countryToSend(visitor: HeaderReader): string {
	return countryOf(visitor.get(PROXY_HEADER)) ?? UNKNOWN;
}

/** The visitor's country on a request to the API, or null. */
export function visitorCountry(headers: HeaderReader): string | null {
	const sent = headers.get(VISITOR_COUNTRY_HEADER);
	return countryOf(sent === null ? headers.get(PROXY_HEADER) : sent);
}
