import type { MetadataRoute } from "next";
import { NEWS_ITEM_PATH } from "@/src/lib/seo/news-sitemap";
import { buildRobots } from "@/src/lib/seo/robots";
import { SITE_URL } from "@/src/lib/site";

/** Rules and PRIVATE_PATHS live in src/lib/seo/robots.ts. */
export default function robots(): MetadataRoute.Robots {
	return buildRobots({
		siteUrl: SITE_URL,
		newsSitemap: NEWS_ITEM_PATH !== null,
	});
}
