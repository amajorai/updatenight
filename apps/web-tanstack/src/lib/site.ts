import { siteUrlFrom } from "@updatenight/env/site";

/**
 * Public address of the site, for absolute URLs in structured data. Set at
 * build time with VITE_SITE_URL (a build argument of the Dockerfile); unset
 * means the default in packages/env/src/site.ts.
 */
export const SITE_URL = siteUrlFrom(import.meta.env.VITE_SITE_URL);
