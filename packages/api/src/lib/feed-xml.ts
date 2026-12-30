// Text and links for the XML the API serves. The feeds of the website do the
// same in apps/web/src/lib/seo/xml.ts and apps/web/src/lib/news.ts.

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

/**
 * Text or an attribute value safe to put inside an XML document. Characters
 * XML does not allow are left out: one of them makes the whole file invalid.
 */
export function escapeXml(value: string): string {
	const allowed = [...value].filter((char) =>
		isXmlChar(char.codePointAt(0) ?? 0)
	);
	return allowed
		.join("")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

/**
 * Adds `ref=updatenight` to the query of an outbound link, in front of a
 * hash. An address that cannot be parsed is returned as it is.
 */
export function withRef(url: string): string {
	try {
		const parsed = new URL(url);
		parsed.searchParams.set("ref", "updatenight");
		return parsed.toString();
	} catch {
		return url;
	}
}
