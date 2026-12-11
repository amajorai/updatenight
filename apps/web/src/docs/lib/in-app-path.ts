/**
 * An address on the app itself as a path ("/device"), else unchanged. The
 * docs are pages of the app, so a link from a page to the app stays in the
 * same tab and under the same session (components/mdx/app-link.tsx). The
 * Markdown copies keep the full address, which a reader elsewhere needs.
 */
export function inAppPath(url: string, origin: string): string {
	if (url === origin) {
		return "/";
	}
	const rest = url.slice(origin.length);
	return url.startsWith(origin) && IN_APP_REST.test(rest) ? rest : url;
}

const IN_APP_REST = /^[/?#]/;
