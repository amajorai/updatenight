import { previewMetadata } from "./preview.ts";

/**
 * The title, description and picture a page gives for link previews. It
 * reads only the <meta> and <title> tags, up to a set length and number.
 */

const MAX_TAG_LENGTH = 6000;
const MAX_TAGS = 400;
const CAPITALS = /[A-Z]+/g;
const META_NAME = /\b(?:property|name)\s{0,5}=\s{0,5}["']([^"']{1,80})["']/i;
const META_CONTENT = /\bcontent\s{0,5}=\s{0,5}(?:"([^"]*)"|'([^']*)')/i;

const HTML_ENTITIES: Record<string, string> = {
	"&amp;": "&",
	"&apos;": "'",
	"&#39;": "'",
	"&gt;": ">",
	"&lt;": "<",
	"&quot;": '"',
};
const HTML_ENTITY_PATTERN = /&(amp|apos|#39|gt|lt|quot);/gi;

function decodeHtmlEntities(value: string): string {
	return value.replace(
		HTML_ENTITY_PATTERN,
		(entity) => HTML_ENTITIES[entity.toLowerCase()] ?? entity
	);
}

/** ASCII letters only, so every index stays the same as in the page. */
function lowercase(html: string): string {
	return html.replace(CAPITALS, (letters) => letters.toLowerCase());
}

/** The first content of each named <meta> tag, by lowercase name. */
function metaTags(html: string): Map<string, string> {
	const found = new Map<string, string>();
	const lower = lowercase(html);
	let from = lower.indexOf("<meta");
	for (let count = 0; from !== -1 && count < MAX_TAGS; count++) {
		const end = lower.indexOf(">", from);
		if (end === -1) {
			break;
		}
		if (end - from <= MAX_TAG_LENGTH) {
			const tag = html.slice(from, end);
			const name = tag.match(META_NAME)?.[1]?.toLowerCase();
			const content = tag.match(META_CONTENT);
			const value = content?.[1] ?? content?.[2];
			if (name && value && !found.has(name)) {
				found.set(name, value);
			}
		}
		from = lower.indexOf("<meta", end);
	}
	return found;
}

function titleTag(html: string): string | null {
	const lower = lowercase(html);
	const start = lower.indexOf("<title");
	const open = start === -1 ? -1 : lower.indexOf(">", start);
	const close = open === -1 ? -1 : lower.indexOf("</title", open);
	return close === -1 ? null : html.slice(open + 1, close).trim() || null;
}

/** The preview of a page that was fetched from `url`. */
export function pagePreview(url: string, html: string) {
	const meta = metaTags(html);
	const text = (value: string | null | undefined) =>
		value ? decodeHtmlEntities(value) : null;
	// Entities are decoded first, so the bounded metadata normalizer validates
	// the same values the client will receive.
	return previewMetadata(url, {
		ogTitle: text(
			meta.get("og:title") ?? meta.get("twitter:title") ?? titleTag(html)
		),
		ogDescription: text(
			meta.get("og:description") ??
				meta.get("twitter:description") ??
				meta.get("description")
		),
		ogImage: text(meta.get("og:image") ?? meta.get("twitter:image:src")),
	});
}
