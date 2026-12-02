import { Hono } from "hono";
import { connectedDb } from "../lib/connected-db.ts";
import type { AppEnv } from "../types.ts";

/**
 * Admin routes of the automatic scrape: what it does and found, and a run
 * on demand. Mounted under the admin router, which checks the admin role.
 */
const adminAutoScrape = new Hono<AppEnv>();

adminAutoScrape.get("/scrape/auto", async (c) => {
	const { autoScrapeStatus } = await import("@updatenight/scraper");
	const { ScrapeJob, TrendingCandidate } = await connectedDb();
	return c.json(await autoScrapeStatus({ ScrapeJob, TrendingCandidate }));
});

adminAutoScrape.post("/scrape/auto/run", async (c) => {
	const { AutoRunBusyError, startAutoScrape } = await import(
		"@updatenight/scraper"
	);
	try {
		const { jobId } = await startAutoScrape("admin");
		return c.json({ jobId });
	} catch (error) {
		if (error instanceof AutoRunBusyError) {
			return c.json({ error: error.message, jobId: error.jobId }, 409);
		}
		return c.json(
			{ error: error instanceof Error ? error.message : String(error) },
			500
		);
	}
});

export { adminAutoScrape };
