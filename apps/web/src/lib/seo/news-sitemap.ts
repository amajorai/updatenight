import { isRecord } from "../is-record";
import { newsItemPath } from "../news";
import { NEWS_ITEMS_INDEXABLE, SITE_NAME } from "./metadata";
import { siteUrlFor } from "./sitemap";
import { escapeXml } from "./xml";

/** Google News lists articles of the last two days only. */
export const NEWS_SITEMAP_WINDOW_MS = 48 * 60 * 60 * 1000;
/** A Google News sitemap holds at most 1,000 articles. */
export const NEWS_SITEMAP_LIMIT = 1000;
/** Language of every story on the site (ISO 639). */
export const NEWS_SITEMAP_LANGUAGE = "en";

/** A recent published news item as /api/sitemap.json?part=news sends it. */
export interface RecentNewsItem {
	id: string;
	postedAt: string;
	title: string;
}

/**
 * Site path of a news item's own page (app/news/[id]), or null while those
 * pages are kept out of search (NEWS_ITEMS_INDEXABLE). Null also leaves the
 * news sitemap out of robots.txt.
 */
export const NEWS_ITEM_PATH: ((id: string) => string) | null =
	NEWS_ITEMS_INDEXABLE ? newsItemPath : null;

export interface NewsSitemapArticle {
	path: string;
	publishedAt: string;
	title: string;
}

/** True for an item with the fields a news sitemap entry needs. */
function isRecentNewsItem(value: unknown): value is RecentNewsItem {
	return (
		isRecord(value) &&
		typeof value.id === "string" &&
		value.id !== "" &&
		typeof value.postedAt === "string" &&
		typeof value.title === "string"
	);
}

/**
 * Articles for the news sitemap: items posted in the 48 hours before `now`
 * (never in the future), that have a page on the site, newest first, capped.
 * Google News takes nothing older, so a quiet two days is an empty list.
 * Items without an id, date or title are skipped.
 */
export function newsSitemapArticles(
	items: readonly unknown[],
	now: Date,
	pathFor: ((id: string) => string) | null
): NewsSitemapArticle[] {
	if (!pathFor) {
		return [];
	}
	const end = now.getTime();
	const start = end - NEWS_SITEMAP_WINDOW_MS;
	return items
		.filter(isRecentNewsItem)
		.filter((item) => {
			const posted = Date.parse(item.postedAt);
			return posted >= start && posted <= end && item.title.trim() !== "";
		})
		.sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt))
		.slice(0, NEWS_SITEMAP_LIMIT)
		.map((item) => ({
			path: pathFor(item.id),
			publishedAt: new Date(Date.parse(item.postedAt)).toISOString(),
			title: item.title.trim(),
		}));
}

/** The Google News sitemap document. */
export function buildNewsSitemapXml(
	siteUrl: string,
	articles: readonly NewsSitemapArticle[],
	language = NEWS_SITEMAP_LANGUAGE
): string {
	const publication = `      <news:publication>\n        <news:name>${escapeXml(SITE_NAME)}</news:name>\n        <news:language>${language}</news:language>\n      </news:publication>`;
	const urls = articles
		.map(
			(article) =>
				`  <url>\n    <loc>${escapeXml(siteUrlFor(siteUrl, article.path))}</loc>\n    <news:news>\n${publication}\n      <news:publication_date>${article.publishedAt}</news:publication_date>\n      <news:title>${escapeXml(article.title)}</news:title>\n    </news:news>\n  </url>`
		)
		.join("\n");
	const body = urls ? `${urls}\n` : "";
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${body}</urlset>\n`;
}
