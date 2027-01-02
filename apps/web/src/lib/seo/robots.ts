import type { MetadataRoute } from "next";

/**
 * Signed-in, personal and operational areas that search engines skip. The sign
 * in and sign up pages are open, but not their copies with a `?redirect=` for
 * every page of the site, and neither is the claim form of each publisher.
 */
export const PRIVATE_PATHS = [
	"/accept-invitation",
	"/account",
	"/admin",
	"/alerts/unsubscribe",
	"/api/",
	"/confirm-email",
	"/dashboard",
	"/dev",
	"/device",
	"/insights",
	"/library",
	"/login?",
	"/messages",
	"/org",
	"/outreach/unsubscribe",
	"/portfolio",
	"/profile",
	"/publishers/*/claim",
	"/search",
	"/settings",
	"/signup?",
	"/stacks/yours",
	"/success",
];

/**
 * The newsletter's link pages: they carry a reader's signed token. The
 * archive (/newsletter) and the issues (/newsletter/<slug>) stay open.
 */
export const NEWSLETTER_PRIVATE_PATHS = [
	"/newsletter/confirm",
	"/newsletter/preferences",
	"/newsletter/unsubscribe",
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
	/**
	 * The public newsletter switch (src/lib/newsletter-public.ts). While it
	 * is off robots.txt names no newsletter path; its token pages are noindex
	 * on their own.
	 */
	newsletter: boolean;
	/** List the Google News sitemap too (only once it has articles). */
	newsSitemap: boolean;
	siteUrl: string;
}

/** The paths robots.txt closes. */
export function privatePaths({
	newsletter,
}: Pick<RobotsOptions, "newsletter">): string[] {
	return newsletter
		? [...PRIVATE_PATHS, ...NEWSLETTER_PRIVATE_PATHS].sort()
		: [...PRIVATE_PATHS];
}

/** robots.txt: everything public is open, the private paths are closed. */
export function buildRobots({
	newsletter,
	newsSitemap,
	siteUrl,
}: RobotsOptions): MetadataRoute.Robots {
	const disallow = privatePaths({ newsletter });
	return {
		rules: [
			{ userAgent: "*", allow: "/", disallow },
			{ userAgent: AI_CRAWLERS, allow: "/", disallow },
		],
		sitemap: [
			`${siteUrl}/sitemap.xml`,
			...(newsSitemap ? [`${siteUrl}/news-sitemap.xml`] : []),
		],
		host: siteUrl,
	};
}
