import type { Metadata } from "next";

// Public origin of the web app. Used for metadataBase, canonical URLs and
// structured data. Override per deployment with NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (
	process.env.NEXT_PUBLIC_SITE_URL || "https://app.updatenight.com"
).replace(/\/+$/, "");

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
