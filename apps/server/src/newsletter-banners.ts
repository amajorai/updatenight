/**
 * The banners of the newsletter issues sent before banners existed, built as
 * an entry of the server bundle (tsdown.config.ts), so it runs inside the
 * server container where the picture bucket's keys are:
 *
 *   docker exec <server container> bun run dist/newsletter-banners.mjs
 *
 * It makes the banner of every sent issue that has none and sends nothing.
 * It can run twice: a banner that is there is never drawn again. Exit code 1
 * when one failed (packages/scraper/src/newsletter/command.ts).
 */
import { runBannerBackfill } from "@updatenight/api/newsletter-banners";

process.exit(await runBannerBackfill());
