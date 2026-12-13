/**
 * The internal newsletter test send, built as a second entry of the server
 * bundle (tsdown.config.ts), so it runs inside the server container where
 * the useSend key is:
 *
 *   docker exec <server container> bun run dist/newsletter-test-send.mjs --to auth-test@updatenight.com
 *
 * It sends ONE test email of the newest issue to ONE address of
 * NEWSLETTER_TEST_RECIPIENTS and exits with 0, or prints why not and exits
 * with 1 (packages/scraper/src/newsletter/internal-test-send.ts).
 */
import { runInternalTestSend } from "@updatenight/api/newsletter-test-send";

process.exit(await runInternalTestSend(process.argv.slice(2)));
