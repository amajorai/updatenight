import type { MetadataRoute } from "next";
import { SITE_URL } from "@/src/lib/site";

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
	"/org",
	"/portfolio",
	"/profile",
	"/search",
	"/settings",
	"/success",
];

export default function robots(): MetadataRoute.Robots {
	return {
		rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
		sitemap: `${SITE_URL}/sitemap.xml`,
		host: SITE_URL,
	};
}
