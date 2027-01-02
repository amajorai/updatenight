/**
 * The banners of past newsletter issues for the server bundle's own entry
 * (apps/server/src/newsletter-banners.ts). The server reaches the scraper
 * package through this one, as it does for the test send
 * (newsletter-test-send.ts).
 */
export { runBannerBackfill } from "@updatenight/scraper/newsletter-banners";
