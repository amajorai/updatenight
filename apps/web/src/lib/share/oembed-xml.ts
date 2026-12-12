import { escapeHtml } from "./embed";

/**
 * The oEmbed answer as XML (https://oembed.com section 2.3.4): one
 * <oembed> root with an element per field, text escaped, so `html` arrives
 * as text and never as markup.
 */

export type OEmbedFormat = "json" | "xml";

/**
 * The format asked for, or null for one this site does not answer (the
 * route sends 501 for those). Case and surrounding spaces are ignored, so
 * `format=XML` is answered in XML rather than refused.
 */
export function parseOEmbedFormat(value: string | null): OEmbedFormat | null {
	const format = value?.trim().toLowerCase() ?? "";
	if (format === "" || format === "json") {
		return "json";
	}
	return format === "xml" ? "xml" : null;
}

export function oembedXml(
	answer: Readonly<Record<string, string | number>>
): string {
	const fields = Object.entries(answer)
		.map(([key, value]) => `<${key}>${escapeHtml(String(value))}</${key}>`)
		.join("");
	return `<?xml version="1.0" encoding="utf-8" standalone="yes"?>\n<oembed>${fields}</oembed>\n`;
}

/** An error in the asked format: XML askers get an XML body too. */
export function oembedErrorXml(error: string): string {
	return `<?xml version="1.0" encoding="utf-8" standalone="yes"?>\n<error>${escapeHtml(error)}</error>\n`;
}
