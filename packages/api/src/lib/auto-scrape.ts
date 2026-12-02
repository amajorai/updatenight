/**
 * Starts the automatic scrape scheduler inside the API server (see
 * packages/scraper/src/auto/scheduler.ts). Nothing is loaded unless
 * AUTO_SCRAPE_ENABLED is set, so a server without it starts as before.
 */
export async function startAutoScrapeInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (!source.AUTO_SCRAPE_ENABLED?.trim()) {
		return;
	}
	const { runAutoScrapeIfDue, startAutoScrapeScheduler } = await import(
		"@updatenight/scraper"
	);
	startAutoScrapeScheduler(source, {
		runIfDue: runAutoScrapeIfDue,
		log: (line) => console.log(`[auto-scrape] ${line}`),
		setTimer: (work, ms) => setTimeout(work, ms),
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
	});
}
