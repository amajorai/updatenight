/**
 * Crawlers, link previews and scripts by their user agent. They open pages
 * too, but nobody reads the post, so they are no view and no visit.
 */
const BOT_AGENT =
	/bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|curl\/|wget|python|okhttp|axios|go-http|java\/|httpclient|phantomjs|puppeteer|playwright|selenium/i;

/** Whether a request comes from a bot. A browser always names itself. */
export function isBotAgent(agent: string | null | undefined): boolean {
	return !agent?.trim() || BOT_AGENT.test(agent);
}
