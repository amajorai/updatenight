/**
 * Reads the items of an RSS 2.0 or Atom feed. Pure and tolerant: a feed is
 * text from a stranger, so nothing here trusts its shape. An item without a
 * title or an https link is left out; a broken feed gives an empty list.
 */
import { clipText } from "../bulk/clip-text.ts";
import { decodeEntities, htmlToText } from "../bulk/page-text.ts";

export interface FeedItem {
	publishedAt?: Date;
	summary?: string;
	title: string;
	url: string;
}

/** Items read from one feed at most, whatever the feed holds. */
export const MAX_FEED_ITEMS = 60;
const MAX_TITLE = 300;
const MAX_SUMMARY = 600;
const MAX_URL = 2048;

const ITEM_RE = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
const CDATA_RE = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
const ATOM_LINK_RE = /<link\b([^>]*)\/?>/gi;
const HREF_RE = /\bhref\s*=\s*("([^"]*)"|'([^']*)')/i;
const REL_RE = /\brel\s*=\s*("([^"]*)"|'([^']*)')/i;
const PERMALINK_FALSE_RE = /\bisPermaLink\s*=\s*["']false["']/i;
const SPACES_RE = /\s+/g;

function tagRe(name: string): RegExp {
	// String.raw keeps \b and \s for the pattern instead of the string.
	return new RegExp(String.raw`<${name}\b([^>]*)>([\s\S]*?)</${name}>`, "i");
}

const TITLE_RE = tagRe("title");
const LINK_RE = tagRe("link");
const GUID_RE = tagRe("guid");
const DATE_RES = [
	tagRe("pubDate"),
	tagRe("published"),
	tagRe("updated"),
	tagRe("dc:date"),
];
const SUMMARY_RES = [
	tagRe("description"),
	tagRe("summary"),
	tagRe("content:encoded"),
	tagRe("content"),
];

/** The text of a tag: CDATA opened, entities decoded, markup removed. */
function plainText(raw: string | undefined, max: number): string | undefined {
	if (!raw) {
		return;
	}
	const opened = decodeEntities(raw.replace(CDATA_RE, "$1"));
	return clipText(htmlToText(opened, max * 4).replace(SPACES_RE, " "), max);
}

function httpsUrl(raw: string | undefined): string | undefined {
	const value = decodeEntities((raw ?? "").replace(CDATA_RE, "$1")).trim();
	if (!value || value.length > MAX_URL) {
		return;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" ? url.href : undefined;
	} catch {
		return;
	}
}

/** The page an item points at: the Atom alternate link, else the RSS link. */
function itemUrl(body: string): string | undefined {
	let fallback: string | undefined;
	for (const match of body.matchAll(ATOM_LINK_RE)) {
		const attributes = match[1] ?? "";
		const href = HREF_RE.exec(attributes);
		const url = httpsUrl(href?.[2] ?? href?.[3]);
		if (!url) {
			continue;
		}
		const rel = REL_RE.exec(attributes);
		const relation = (rel?.[2] ?? rel?.[3] ?? "alternate").toLowerCase();
		if (relation === "alternate") {
			return url;
		}
		fallback ??= url;
	}
	const link = httpsUrl(LINK_RE.exec(body)?.[2]);
	if (link) {
		return link;
	}
	const guid = GUID_RE.exec(body);
	if (guid && !PERMALINK_FALSE_RE.test(guid[1] ?? "")) {
		return httpsUrl(guid[2]) ?? fallback;
	}
	return fallback;
}

function itemDate(body: string): Date | undefined {
	for (const re of DATE_RES) {
		const raw = re.exec(body)?.[2]?.replace(CDATA_RE, "$1").trim();
		if (!raw) {
			continue;
		}
		const date = new Date(raw);
		if (!Number.isNaN(date.getTime())) {
			return date;
		}
	}
	return;
}

function itemSummary(body: string): string | undefined {
	for (const re of SUMMARY_RES) {
		const summary = plainText(re.exec(body)?.[2], MAX_SUMMARY);
		if (summary) {
			return summary;
		}
	}
	return;
}

/** The items of a feed in feed order, at most MAX_FEED_ITEMS. */
export function parseFeed(xml: string): FeedItem[] {
	const items: FeedItem[] = [];
	for (const match of xml.matchAll(ITEM_RE)) {
		if (items.length >= MAX_FEED_ITEMS) {
			break;
		}
		const body = match[2] ?? "";
		const title = plainText(TITLE_RE.exec(body)?.[2], MAX_TITLE);
		const url = itemUrl(body);
		if (!(title && url)) {
			continue;
		}
		const publishedAt = itemDate(body);
		const summary = itemSummary(body);
		items.push({
			title,
			url,
			...(publishedAt ? { publishedAt } : {}),
			...(summary && summary !== title ? { summary } : {}),
		});
	}
	return items;
}
