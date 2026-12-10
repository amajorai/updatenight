import { siteUrlFrom } from "@updatenight/env/site";

/**
 * The web app the phone app opens for pricing and the account page. Set at
 * build time with EXPO_PUBLIC_SITE_URL; unset means the default in
 * packages/env/src/site.ts. Expo writes the value in only when it is read as
 * process.env.EXPO_PUBLIC_SITE_URL, so it is read here by that exact name.
 */
export const SITE_URL = siteUrlFrom(process.env.EXPO_PUBLIC_SITE_URL);
