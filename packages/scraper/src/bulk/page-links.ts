/**
 * The links of a fetched HTML page with their visible text. The components
 * AI step and the deals stage both read a page's links through this one
 * parser; each passes its own rule for which links to keep.
 */
import { decodeEntities } from "./page-text.ts";

const ANCHOR_RE =
	/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
const TAG_RE = /<[^>]+>/g;
export const SPACE_RE = /\s+/g;
const LINK_TEXT_CHARS = 80;

export interface PageLink {
	text: string;
	url: string;
}

export interface PageLinkRules {
	/** Whether to offer this absolute link (query and hash still on it). */
	keep: (url: URL) => boolean;
	/** Stop after this many distinct links. */
	max?: number;
}

/** Text of an anchor: tags dropped, entities decoded, whitespace collapsed. */
function anchorText(raw: string): string {
	return decodeEntities(raw.replace(TAG_RE, " ").replace(SPACE_RE, " "))
		.trim()
		.slice(0, LINK_TEXT_CHARS);
}

/**
 * Links of a page that `rules.keep` accepts, made absolute against
 * `pageUrl`, without query or hash, each URL once with its first text.
 */
export function pageLinks(
	html: string,
	pageUrl: string,
	rules: PageLinkRules
): PageLink[] {
	const base = new URL(pageUrl);
	const max = rules.max ?? Number.POSITIVE_INFINITY;
	const links = new Map<string, PageLink>();
	for (const match of html.matchAll(ANCHOR_RE)) {
		if (links.size >= max) {
			break;
		}
		const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
		let url: URL;
		try {
			url = new URL(href, base);
		} catch {
			continue;
		}
		if (!rules.keep(url)) {
			continue;
		}
		url.search = "";
		url.hash = "";
		if (!links.has(url.href)) {
			links.set(url.href, { text: anchorText(match[4] ?? ""), url: url.href });
		}
	}
	return [...links.values()];
}
