import { serverStop } from "@updatenight/config/server-stop";
import { startGithubStarsRefresh } from "./github-stars-refresh.ts";

/**
 * Starts the automatic scrape scheduler inside the API server (see
 * packages/scraper/src/auto/scheduler.ts), and with it the hourly refresh of
 * GitHub star counts. Nothing is loaded unless AUTO_SCRAPE_ENABLED is set,
 * so a server without it starts as before.
 */
export async function startAutoScrapeInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (!source.AUTO_SCRAPE_ENABLED?.trim()) {
		return;
	}
	const { runAutoScrapeIfDue, runGithubStarsJob, startAutoScrapeScheduler } =
		await import("@updatenight/scraper");
	const log = (line: string) => console.log(`[auto-scrape] ${line}`);
	const { setTimer } = serverStop;
	const clearTimer = (timer: unknown) =>
		clearTimeout(timer as ReturnType<typeof setTimeout>);
	const scheduler = startAutoScrapeScheduler(source, {
		runIfDue: runAutoScrapeIfDue,
		log,
		setTimer,
		clearTimer,
	});
	// The star counts follow the same switch: off when the scheduler is off.
	if (scheduler) {
		startGithubStarsRefresh(source, {
			run: runGithubStarsJob,
			log,
			setTimer,
			clearTimer,
		});
	}
}
