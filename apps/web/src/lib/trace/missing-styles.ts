// The stylesheets a page asked for and did not get. When one fails, React
// gives up on a part of the page and says only "CSS failed to load", so an
// error report carries their addresses (see report-client-error.ts).

/** Most addresses one report carries, as the API keeps them. */
const MAX_STYLES = 3;

/**
 * True when the page has no rules from this link: still loading, or failed.
 * Uses nothing outside its body: its text is in the inline script of every
 * page too (src/lib/fresh/stale-code-guard.ts).
 */
export function isMissing(
	link: Pick<HTMLLinkElement, "href" | "sheet">,
	origin: string | undefined = globalThis.location?.origin
): boolean {
	if (!link.sheet) {
		return true;
	}
	try {
		// A stylesheet that failed (a 404, no network) is there without a rule.
		return link.sheet.cssRules.length === 0;
	} catch {
		// Another site's stylesheet: its rules cannot be read, so do not guess.
		// Of a file of this site they can, unless it was lost on the way.
		return new URL(link.href).origin === origin;
	}
}

/** The addresses of the stylesheets `page` has not loaded; null for none. */
export function missingStyles(
	page: Pick<Document, "querySelectorAll"> | undefined = globalThis.document
): string[] | null {
	if (!page) {
		return null;
	}
	const links = page.querySelectorAll<HTMLLinkElement>(
		'link[rel="stylesheet"]'
	);
	const missing = Array.from(links)
		.filter((link) => isMissing(link))
		.slice(0, MAX_STYLES)
		.map((link) => link.href);
	return missing.length > 0 ? missing : null;
}
