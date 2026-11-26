// Public origin of the web app. Used for metadataBase, canonical URLs and
// structured data. Override per deployment with NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (
	process.env.NEXT_PUBLIC_SITE_URL || "https://app.updatenight.com"
).replace(/\/+$/, "");
