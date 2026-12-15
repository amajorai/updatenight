import { withRef } from "@/src/lib/news";
import { SITE_NAME } from "./metadata";
import { escapeXml } from "./xml";

/**
 * RSS 2.0, Atom 1.0 and JSON Feed 1.1 documents from one channel shape. The
 * news feeds point each item at its source (news items have no page here),
 * the tools feed at the tool's page. Dates come from the data, never the
 * clock, except the channel date of an empty feed.
 */

/** Items per feed. */
export const FEED_ITEM_LIMIT = 50;

export interface FeedItem {
	authorName?: string;
	categories?: string[];
	/** Stable id, the same in every format and every rebuild. */
	id: string;
	/** Absolute https image URL. */
	image?: string;
	/** ISO date. */
	published: string;
	summary?: string;
	title: string;
	/** Absolute URL the item opens. */
	url: string;
}

export interface FeedChannel {
	description: string;
	/** Absolute URL of the feed document itself. */
	feedUrl: string;
	/** Absolute URL of the page the feed belongs to. */
	homeUrl: string;
	items: FeedItem[];
	title: string;
}

const HTTPS_URL = /^https?:\/\//;

function validDate(value: string | undefined): Date | null {
	if (!value) {
		return null;
	}
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Items fit for a feed: a title, a real date and an absolute URL; newest
 * first, capped at FEED_ITEM_LIMIT.
 */
export function feedItems(items: readonly FeedItem[]): FeedItem[] {
	return items
		.filter(
			(item) =>
				item.title.trim() !== "" &&
				validDate(item.published) !== null &&
				HTTPS_URL.test(item.url)
		)
		.sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
		.slice(0, FEED_ITEM_LIMIT);
}

/** Date of the newest item, or `fallback` for an empty feed. */
function channelDate(items: readonly FeedItem[], fallback: Date): Date {
	const newest = items[0] ? validDate(items[0].published) : null;
	return newest ?? fallback;
}

function tag(name: string, value: string | undefined): string {
	return value ? `<${name}>${escapeXml(value)}</${name}>` : "";
}

export function buildRss(channel: FeedChannel, now: Date): string {
	const items = feedItems(channel.items);
	const updated = channelDate(items, now).toUTCString();
	const body = items
		.map((item) => {
			const published = new Date(item.published).toUTCString();
			const lines = [
				tag("title", item.title),
				tag("link", item.url),
				`<guid isPermaLink="false">${escapeXml(item.id)}</guid>`,
				tag("description", item.summary),
				`<pubDate>${published}</pubDate>`,
				tag("dc:creator", item.authorName),
				...(item.categories ?? []).map((category) => tag("category", category)),
				// Media RSS, because an enclosure needs a byte size we do not have.
				item.image
					? `<media:content url="${escapeXml(item.image)}" medium="image"/>`
					: "",
			].filter(Boolean);
			return `    <item>\n      ${lines.join("\n      ")}\n    </item>`;
		})
		.join("\n");
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">',
		"  <channel>",
		`    ${tag("title", channel.title)}`,
		`    ${tag("link", channel.homeUrl)}`,
		`    ${tag("description", channel.description)}`,
		"    <language>en</language>",
		`    <lastBuildDate>${updated}</lastBuildDate>`,
		`    <atom:link href="${escapeXml(channel.feedUrl)}" rel="self" type="application/rss+xml"/>`,
		...(body ? [body] : []),
		"  </channel>",
		"</rss>",
		"",
	].join("\n");
}

export function buildAtom(channel: FeedChannel, now: Date): string {
	const items = feedItems(channel.items);
	const updated = channelDate(items, now).toISOString();
	const entries = items
		.map((item) => {
			const published = new Date(item.published).toISOString();
			const lines = [
				tag("title", item.title),
				`<link href="${escapeXml(item.url)}"/>`,
				tag("id", item.id),
				`<published>${published}</published>`,
				`<updated>${published}</updated>`,
				tag("summary", item.summary),
				item.authorName
					? `<author><name>${escapeXml(item.authorName)}</name></author>`
					: "",
				...(item.categories ?? []).map(
					(category) => `<category term="${escapeXml(category)}"/>`
				),
			].filter(Boolean);
			return `  <entry>\n    ${lines.join("\n    ")}\n  </entry>`;
		})
		.join("\n");
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">',
		`  ${tag("title", channel.title)}`,
		`  ${tag("subtitle", channel.description)}`,
		`  <link href="${escapeXml(channel.homeUrl)}"/>`,
		`  <link href="${escapeXml(channel.feedUrl)}" rel="self" type="application/atom+xml"/>`,
		`  ${tag("id", channel.homeUrl)}`,
		`  <updated>${updated}</updated>`,
		`  <author><name>${escapeXml(SITE_NAME)}</name></author>`,
		...(entries ? [entries] : []),
		"</feed>",
		"",
	].join("\n");
}

export function buildJsonFeed(channel: FeedChannel): string {
	const items = feedItems(channel.items).map((item) => ({
		id: item.id,
		url: item.url,
		title: item.title,
		...(item.summary ? { summary: item.summary } : {}),
		content_text: item.summary || item.title,
		...(item.image ? { image: item.image } : {}),
		date_published: new Date(item.published).toISOString(),
		...(item.authorName ? { authors: [{ name: item.authorName }] } : {}),
		...(item.categories?.length ? { tags: item.categories } : {}),
	}));
	return JSON.stringify(
		{
			version: "https://jsonfeed.org/version/1.1",
			title: channel.title,
			home_page_url: channel.homeUrl,
			feed_url: channel.feedUrl,
			description: channel.description,
			language: "en",
			authors: [{ name: SITE_NAME }],
			items,
		},
		null,
		2
	);
}

/** A news item as /api/news sends it. */
export interface ApiFeedNews {
	_id: string;
	category?: string;
	image?: string;
	postedAt: string;
	sourceName?: string;
	sourceUrl: string;
	summary?: string;
	title: string;
	topics?: string[];
}

function newsCategories(item: ApiFeedNews): string[] {
	if (item.topics?.length) {
		return item.topics;
	}
	return item.category ? [item.category] : [];
}

/** News items open their source, with our ref, like the news page does. */
export function newsFeedItems(
	siteUrl: string,
	news: readonly ApiFeedNews[]
): FeedItem[] {
	return news.map((item) => ({
		id: `${siteUrl}/news#${item._id}`,
		title: item.title,
		url: withRef(item.sourceUrl),
		summary: item.summary,
		published: item.postedAt,
		authorName: item.sourceName,
		categories: newsCategories(item),
		image: item.image && HTTPS_URL.test(item.image) ? item.image : undefined,
	}));
}

/** A tool as /api/entries sends it. */
export interface ApiFeedEntry {
	categories?: string[];
	description?: string;
	name: string;
	publishedAt?: string;
	slug: string;
	tagline?: string;
}

/** New tools open their page on the site. */
export function toolFeedItems(
	siteUrl: string,
	tools: readonly ApiFeedEntry[]
): FeedItem[] {
	return tools.map((tool) => {
		const url = `${siteUrl}/tools/${encodeURIComponent(tool.slug)}`;
		return {
			id: url,
			title: tool.name,
			url,
			summary: tool.tagline || tool.description,
			published: tool.publishedAt ?? "",
			categories: tool.categories ?? [],
		};
	});
}
