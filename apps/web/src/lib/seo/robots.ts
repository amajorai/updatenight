import type { MetadataRoute } from "next";

/** Signed-in, personal and operational areas that search engines skip. */
export const PRIVATE_PATHS = [
	"/account",
	"/admin",
	"/api/",
	"/cart",
	"/dashboard",
	"/dev",
	"/device",
	"/library",
	// The newsletter's link pages carry a reader's signed token; the archive
	// (/newsletter) and the issues (/newsletter/<slug>) stay open.
	"/newsletter/confirm",
	"/newsletter/preferences",
	"/newsletter/unsubscribe",
	"/org",
	"/portfolio",
	"/profile",
	"/search",
	"/settings",
	"/success",
];

/**
 * AI search and assistant crawlers, named so that a default block somewhere
 * upstream never shuts them out: the catalog should be found and cited in AI
 * answers. They get the same rules as every other crawler.
 */
export const AI_CRAWLERS = [
	"GPTBot",
	"OAI-SearchBot",
	"ChatGPT-User",
	"ClaudeBot",
	"Claude-SearchBot",
	"Claude-User",
	"PerplexityBot",
	"Perplexity-User",
	"Google-Extended",
	"Applebot-Extended",
	"Amazonbot",
	"DuckAssistBot",
	"MistralAI-User",
	"meta-externalagent",
	"cohere-ai",
	"CCBot",
];

export interface RobotsOptions {
	/** List the Google News sitemap too (only once it has articles). */
	newsSitemap: boolean;
	siteUrl: string;
}

/** robots.txt: everything public is open, PRIVATE_PATHS are closed. */
export function buildRobots({
	newsSitemap,
	siteUrl,
}: RobotsOptions): MetadataRoute.Robots {
	return {
		rules: [
			{ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
			{ userAgent: AI_CRAWLERS, allow: "/", disallow: PRIVATE_PATHS },
		],
		sitemap: [
			`${siteUrl}/sitemap.xml`,
			...(newsSitemap ? [`${siteUrl}/news-sitemap.xml`] : []),
		],
		host: siteUrl,
	};
}
