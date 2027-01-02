/**
 * Pure helpers that turn fetched HTML into model input: visible text, the
 * meta tags the pipeline uses, and a parked-domain check.
 */

const HIDDEN = ["script", "style", "noscript", "svg", "template", "iframe"];
const HIDDEN_OPEN_RE = new RegExp(`<(${HIDDEN.join("|")})\\b`, "gi");
const HIDDEN_CLOSE_RE = new Map(
	HIDDEN.map((tag): [string, RegExp] => [tag, new RegExp(`</${tag}>`, "gi")])
);
const COMMENT_OPEN = "<!--";
const COMMENT_CLOSE = "-->";
const BLOCK_TAG_RE =
	/<\/?(p|div|br|li|ul|ol|h[1-6]|section|article|header|footer|tr|td|pre|blockquote)\b[^>]*>/gi;
const FOR_SALE_RE = /for sale/i;
const SPACES_RE = /[ \t\f\v ]+/g;
const META_TAG_RE = /<meta\b[^>]*>/gi;
const TITLE_OPEN_RE = /<title\b/i;
const TITLE_CLOSE_RE = /<\/title>/gi;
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

// A fetched page can be several megabytes of anything, so each step below
// goes over it once and never starts again from a place it has passed.

/** The page with a space for each comment. One without an end stays. */
function dropComments(html: string): string {
	const parts: string[] = [];
	let from = 0;
	let open = html.indexOf(COMMENT_OPEN);
	while (open >= 0) {
		const close = html.indexOf(COMMENT_CLOSE, open + COMMENT_OPEN.length);
		if (close < 0) {
			break;
		}
		parts.push(html.slice(from, open), " ");
		from = close + COMMENT_CLOSE.length;
		open = html.indexOf(COMMENT_OPEN, from);
	}
	parts.push(html.slice(from));
	return parts.join("");
}

/** Where the closing tag of `name` ends, looking from `from`, or -1. */
function closeOf(html: string, name: string, from: number): number {
	const close = HIDDEN_CLOSE_RE.get(name);
	if (!close) {
		return -1;
	}
	close.lastIndex = from;
	return close.test(html) ? close.lastIndex : -1;
}

/** The page with a space for each script, style and other unseen element. */
function dropHidden(html: string): string {
	const parts: string[] = [];
	// A name whose closing tag does not come again is not looked for twice.
	const unclosed = new Set<string>();
	let from = 0;
	HIDDEN_OPEN_RE.lastIndex = 0;
	for (
		let open = HIDDEN_OPEN_RE.exec(html);
		open;
		open = HIDDEN_OPEN_RE.exec(html)
	) {
		const name = (open[1] ?? "").toLowerCase();
		if (unclosed.has(name)) {
			continue;
		}
		const tagEnd = html.indexOf(">", HIDDEN_OPEN_RE.lastIndex);
		if (tagEnd < 0) {
			break;
		}
		const end = closeOf(html, name, tagEnd + 1);
		if (end < 0) {
			unclosed.add(name);
		} else {
			parts.push(html.slice(from, open.index), " ");
			from = end;
			HIDDEN_OPEN_RE.lastIndex = end;
		}
	}
	parts.push(html.slice(from));
	return parts.join("");
}

/** The part of a page up to its last ">". No tag ends after that. */
function tagged(html: string): [tags: string, rest: string] {
	const end = html.lastIndexOf(">") + 1;
	return [html.slice(0, end), html.slice(end)];
}

/** The page with a space for each tag that is left. "<>" is not a tag. */
function dropTags(html: string): string {
	const parts: string[] = [];
	let from = 0;
	let open = html.indexOf("<");
	while (open >= 0) {
		const close = html.indexOf(">", open + 1);
		if (close < 0) {
			break;
		}
		if (close > open + 1) {
			parts.push(html.slice(from, open), " ");
			from = close + 1;
		}
		open = html.indexOf("<", close);
	}
	parts.push(html.slice(from));
	return parts.join("");
}

/** Visible text of an HTML page, whitespace collapsed, capped at `max`. */
export function htmlToText(html: string, max = 8000): string {
	const [tags, rest] = tagged(dropHidden(dropComments(html)));
	const bare = dropTags(tags.replace(BLOCK_TAG_RE, "\n") + rest);
	const text = decodeEntities(bare)
		.replace(SPACES_RE, " ")
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.join("\n");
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

/** What is between the first title tag and its closing tag. */
function titleOf(html: string): string {
	const open = TITLE_OPEN_RE.exec(html);
	const start = open ? html.indexOf(">", open.index + open[0].length) + 1 : 0;
	if (start === 0) {
		return "";
	}
	TITLE_CLOSE_RE.lastIndex = start;
	const close = TITLE_CLOSE_RE.exec(html);
	return close ? html.slice(start, close.index).trim() : "";
}

/** og: and twitter: meta tags plus the document title. */
export function readPageMeta(html: string, baseUrl: string): PageMeta {
	const meta: Record<string, string> = {};
	for (const tag of tagged(html)[0].match(META_TAG_RE) ?? []) {
		const key = (attribute(tag, "property") ?? attribute(tag, "name"))
			?.toLowerCase()
			.trim();
		const content = attribute(tag, "content");
		if (key && content && !meta[key]) {
			meta[key] = content;
		}
	}
	const title =
		meta["og:title"] ?? meta["twitter:title"] ?? decodeEntities(titleOf(html));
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
