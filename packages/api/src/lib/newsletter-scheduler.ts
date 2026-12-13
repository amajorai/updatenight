/**
 * Starts the newsletter tick inside the API server (see
 * packages/scraper/src/newsletter/scheduler.ts). Nothing is loaded unless
 * NEWSLETTER_ENABLED or NEWSLETTER_SEND_ENABLED is set, so a server without
 * them starts as before. Only the server that holds the newsletter lease in
 * the database acts on a tick, so two replicas never send twice.
 */
export async function startNewsletterInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (
		!(
			source.NEWSLETTER_ENABLED?.trim() ||
			source.NEWSLETTER_SEND_ENABLED?.trim()
		)
	) {
		return;
	}
	const { startNewsletterScheduler } = await import("@updatenight/scraper");
	startNewsletterScheduler(source, {
		log: (line) => console.info(`[newsletter] ${line}`),
		setTimer: (work, ms) => setTimeout(work, ms),
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
	});
}
