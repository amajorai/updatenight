import { siteHostOf, siteUrlFrom } from "@updatenight/env/site";
import type { Metadata } from "next";

// Public origin of the web app. Used for metadataBase, canonical URLs,
// structured data and the analytics domain. Set per deployment with
// NEXT_PUBLIC_SITE_URL, a build argument of apps/web/Dockerfile: Next.js
// writes the value into the build, so a change needs a new build.
export const SITE_URL = siteUrlFrom(process.env.NEXT_PUBLIC_SITE_URL);

/**
 * The docs, which the nav, the footer and the account menu link to. They are
 * pages of this app (app/docs), so a link to them stays in the same tab and
 * under the same session.
 */
export const DOCS_URL = "/docs";

/** The host of SITE_URL, for example the Plausible data-domain. */
export const SITE_HOST = siteHostOf(SITE_URL);

/**
 * Metadata for a detail route whose entry does not exist. The route streams
 * (it has a loading state), so the not-found title must come from here.
 */
export const NOT_FOUND_METADATA: Metadata = {
	title: "Page not found",
	robots: { index: false },
};

/** Robots rule for private pages and the community pages, which are not launched. */
export const NO_INDEX: Metadata["robots"] = { index: false, follow: false };
