import type { MetadataRoute } from "next";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { NEWS_ITEM_PATH } from "@/src/lib/seo/news-sitemap";
import { buildRobots } from "@/src/lib/seo/robots";
import { SITE_URL } from "@/src/lib/site";

// The newsletter switch is read on the running server, not at build time.
export const dynamic = "force-dynamic";

/** Rules and the private paths live in src/lib/seo/robots.ts. */
export default function robots(): MetadataRoute.Robots {
	return buildRobots({
		newsletter: isNewsletterPublic(),
		siteUrl: SITE_URL,
		newsSitemap: NEWS_ITEM_PATH !== null,
	});
}
