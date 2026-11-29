import { SITE_NAME } from "./metadata";
import { siteUrlFor } from "./sitemap";
import { escapeXml } from "./xml";

/** Google News lists articles of the last two days only. */
export const NEWS_SITEMAP_WINDOW_MS = 48 * 60 * 60 * 1000;
/** A Google News sitemap holds at most 1,000 articles. */
export const NEWS_SITEMAP_LIMIT = 1000;

/** A recent published news item as /api/sitemap.json?part=news sends it. */
export interface RecentNewsItem {
	id: string;
	postedAt: string;
	title: string;
}

/**
 * Site path of a news item's own page. Google News only takes articles on
 * the site's own host, and news items today link out to their source with
 * no page of their own, so this is null and the news sitemap stays empty.
 * When news item pages exist, set it (for example `(id) => "/news/" + id`)
 * and the sitemap fills itself.
 */
export const NEWS_ITEM_PATH: ((id: string) => string) | null = null;

export interface NewsSitemapArticle {
	path: string;
	publishedAt: string;
	title: string;
}

/**
 * Articles for the news sitemap: items posted in the 48 hours before `now`
 * (never in the future), that have a page on the site, newest first, capped.
 */
export function newsSitemapArticles(
	items: readonly RecentNewsItem[],
	now: Date,
	pathFor: ((id: string) => string) | null
): NewsSitemapArticle[] {
	if (!pathFor) {
		return [];
	}
	const end = now.getTime();
	const start = end - NEWS_SITEMAP_WINDOW_MS;
	return items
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
	language = "en"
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
