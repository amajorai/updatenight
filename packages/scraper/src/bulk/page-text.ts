/**
 * Pure helpers that turn fetched HTML into model input: visible text, the
 * meta tags the pipeline uses, and a parked-domain check.
 */

const SCRIPT_STYLE_RE =
	/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi;
const COMMENT_RE = /<!--[\s\S]*?-->/g;
const BLOCK_TAG_RE =
	/<\/?(p|div|br|li|ul|ol|h[1-6]|section|article|header|footer|tr|td|pre|blockquote)\b[^>]*>/gi;
const TAG_RE = /<[^>]+>/g;
const FOR_SALE_RE = /for sale/i;
const SPACES_RE = /[ \t\f\v ]+/g;
const NEWLINES_RE = /\s*\n\s*/g;
const META_TAG_RE = /<meta\b[^>]*>/gi;
const TITLE_RE = /<title\b[^>]*>([\s\S]*?)<\/title>/i;
const ATTRIBUTE_RE = (name: string) =>
	new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
const NUMERIC_ENTITY_RE = /&#(x?)([0-9a-f]+);/gi;
const PARKED_RE =
	/\b(this domain (is|may be) for sale|buy this domain|domain is parked|parked free|parkingcrew|sedoparking|bodis\.com|hugedomains|dan\.com\/buy|afternic|domain has expired|this domain has been registered)\b/i;

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	apos: "'",
	gt: ">",
	lt: "<",
	nbsp: " ",
	quot: '"',
	mdash: "-",
	ndash: "-",
	hellip: "...",
	rsquo: "'",
	lsquo: "'",
	rdquo: '"',
	ldquo: '"',
};

export function decodeEntities(value: string): string {
	return value
		.replace(NUMERIC_ENTITY_RE, (_match, hex: string, digits: string) => {
			const code = Number.parseInt(digits, hex ? 16 : 10);
			return Number.isFinite(code) && code > 0 && code < 0x11_00_00
				? String.fromCodePoint(code)
				: "";
		})
		.replace(
			/&([a-z]+);/gi,
			(match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match
		);
}

/** Visible text of an HTML page, whitespace collapsed, capped at `max`. */
export function htmlToText(html: string, max = 8000): string {
	const text = decodeEntities(
		html
			.replace(COMMENT_RE, " ")
			.replace(SCRIPT_STYLE_RE, " ")
			.replace(BLOCK_TAG_RE, "\n")
			.replace(TAG_RE, " ")
	)
		.replace(SPACES_RE, " ")
		.replace(NEWLINES_RE, "\n")
		.trim();
	return text.length > max ? text.slice(0, max) : text;
}

/** One attribute of an HTML tag, entities decoded and trimmed. */
export function attribute(tag: string, name: string): string | undefined {
	const match = ATTRIBUTE_RE(name).exec(tag);
	const value = match?.[2] ?? match?.[3] ?? match?.[4];
	return value === undefined ? undefined : decodeEntities(value).trim();
}

export interface PageMeta {
	description?: string;
	image?: string;
	siteName?: string;
	title?: string;
}

/** og: and twitter: meta tags plus the document title. */
export function readPageMeta(html: string, baseUrl: string): PageMeta {
	const meta: Record<string, string> = {};
	for (const tag of html.match(META_TAG_RE) ?? []) {
		const key = (attribute(tag, "property") ?? attribute(tag, "name"))
			?.toLowerCase()
			.trim();
		const content = attribute(tag, "content");
		if (key && content && !meta[key]) {
			meta[key] = content;
		}
	}
	const title =
		meta["og:title"] ??
		meta["twitter:title"] ??
		decodeEntities(TITLE_RE.exec(html)?.[1]?.trim() ?? "");
	const description =
		meta["og:description"] ?? meta["twitter:description"] ?? meta.description;
	const image = safeImageUrl(
		meta["og:image"] ?? meta["og:image:url"] ?? meta["twitter:image"],
		baseUrl
	);
	return {
		...(title ? { title: title.slice(0, 300) } : {}),
		...(description ? { description: description.slice(0, 1000) } : {}),
		...(meta["og:site_name"]
			? { siteName: meta["og:site_name"].slice(0, 100) }
			: {}),
		...(image ? { image } : {}),
	};
}

/** An https image URL resolved against the page, or undefined. */
export function safeImageUrl(
	value: string | undefined,
	baseUrl: string
): string | undefined {
	if (!value || value.length > 2048) {
		return;
	}
	try {
		const url = new URL(value, baseUrl);
		if (url.protocol !== "https:" || url.username || url.password) {
			return;
		}
		return url.href;
	} catch {
		return;
	}
}

export function looksParked(html: string, text: string): boolean {
	if (PARKED_RE.test(html.slice(0, 20_000))) {
		return true;
	}
	return text.length < 40 && FOR_SALE_RE.test(text);
}

/**
 * Whether a fetch failure means the link is dead: the host does not
 * resolve, or the page answers 404 or 410. Bot blocks, timeouts and
 * non-HTML pages are not dead links.
 */
export function isDeadLinkError(error: unknown): boolean {
	if (!error || typeof error !== "object") {
		return false;
	}
	const { code, status } = error as { code?: unknown; status?: unknown };
	if (code === "dns") {
		return true;
	}
	return code === "http" && (status === 404 || status === 410);
}
