/**
 * The internal newsletter test send for the server bundle's second entry
 * (apps/server/src/newsletter-test-send.ts). The server reaches the scraper
 * package through this one, as it does for the newsletter tick
 * (newsletter-scheduler.ts). What it does is in
 * packages/scraper/src/newsletter/internal-test-send.ts.
 */
export {
	runInternalTestSend,
	TEST_SEND_USAGE,
} from "@updatenight/scraper/newsletter-test-send";
