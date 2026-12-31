const AMP = /&/g;
const LT = /</g;
const GT = />/g;
const QUOTE = /"/g;
const APOS = /'/g;

const TAB = 0x09;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const FIRST_PRINTABLE = 0x20;
const NON_CHARACTERS = new Set([0xff_fe, 0xff_ff]);

/** True for a code point that XML 1.0 allows in a document. */
function isXmlChar(code: number): boolean {
	if (code === TAB || code === LINE_FEED || code === CARRIAGE_RETURN) {
		return true;
	}
	return code >= FIRST_PRINTABLE && !NON_CHARACTERS.has(code);
}

/** Text or attribute value safe to put inside an XML document. */
export function escapeXml(value: string): string {
	let clean = "";
	for (const char of value) {
		if (isXmlChar(char.codePointAt(0) ?? 0)) {
			clean += char;
		}
	}
	return clean
		.replace(AMP, "&amp;")
		.replace(LT, "&lt;")
		.replace(GT, "&gt;")
		.replace(QUOTE, "&quot;")
		.replace(APOS, "&apos;");
}

/** Headers of a public XML or feed document that every visitor shares. */
export function feedHeaders(contentType: string): Record<string, string> {
	return {
		"Content-Type": `${contentType}; charset=utf-8`,
		"Cache-Control": "public, max-age=3600, s-maxage=3600",
	};
}

/** Seconds a crawler or a feed reader should wait after a failed answer. */
export const SITEMAP_RETRY_AFTER = 300;

/** A 503 that nobody caches, so whoever asked keeps what it has and retries. */
function unavailable(text: string): Response {
	return new Response(text, {
		status: 503,
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Cache-Control": "no-store",
			"Retry-After": String(SITEMAP_RETRY_AFTER),
		},
	});
}

/**
 * The answer of a sitemap whose data could not be read: 503 that nobody
 * caches, so crawlers retry and no empty sitemap is ever kept. The error is
 * logged so the failure is seen.
 */
export function sitemapUnavailable(name: string, error: unknown): Response {
	console.error(`[sitemap] ${name}: data unavailable`, error);
	return unavailable("Sitemap data is unavailable. Try again later.\n");
}

/**
 * The answer of `build`, or a 503 when it throws because its data could not
 * be read. An empty feed would tell every reader that all items are gone.
 */
export async function feedOrUnavailable(
	name: string,
	build: () => Promise<Response>
): Promise<Response> {
	try {
		return await build();
	} catch (error) {
		console.error(`[feed] ${name}: data unavailable`, error);
		return unavailable("The feed is unavailable. Try again later.\n");
	}
}
