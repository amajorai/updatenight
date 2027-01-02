export type { SourceAdapter } from "./adapter.ts";
export {
	ingestAllDiscordChannels,
	ingestDiscordChannel,
} from "./adapters/discord.ts";
export { discoverGitHubStars } from "./adapters/github.ts";
export { ingestTelegramPosts } from "./adapters/telegram.ts";
export * from "./auto/index.ts";
export * from "./bulk/index.ts";
export {
	linkLegacyComponents,
	MAX_GITHUB_STARS_LIMIT,
	MAX_GITHUB_WATCH_LIMIT,
	runComponentDiscovery,
	runGithubStars,
	runGithubStarsJob,
	runGithubWatch,
	runGithubWatchJob,
} from "./component-libraries/index.ts";
export {
	assertPublicHttpsUrl,
	fetchPublicHtml,
	PublicFetchError,
	parseComponentLibraryIndex,
	runComponentLibraryImport,
} from "./component-libraries.ts";
export * from "./directory-gaps/index.ts";
export {
	ingestGithubStars,
	runDiscordImport,
	runGithubImport,
	runTelegramImport,
} from "./imports.ts";
export { claimImportJob, isJobAlive, type JobLife } from "./job-life.ts";
export * from "./makers/index.ts";
export {
	listPublicIssues,
	publicIssue,
} from "./newsletter/archive.ts";
export {
	newsletterAutomation,
	nextSendTimes,
} from "./newsletter/automation.ts";
export { makeBannerAgain, makeFirstBanner } from "./newsletter/banner.ts";
export {
	loadNewsletterSettings,
	NEWSLETTER_WEBHOOK_SECRET_ENV,
	NewsletterConfigError,
	type NewsletterSettings,
} from "./newsletter/config.ts";
export { recordClick, recordOpen } from "./newsletter/events.ts";
export {
	forYouEnabled,
	NEWSLETTER_FOR_YOU_ENV,
} from "./newsletter/for-you-switch.ts";
export {
	importSubscribers,
	importWaitlist,
	SubscriberImportStoppedError,
} from "./newsletter/import.ts";
export {
	parseSubscriberCsv,
	SubscriberImportError,
} from "./newsletter/import-csv.ts";
export {
	type BuildIssueInput,
	type BuildIssueResult,
	buildIssue,
	collectIssueLinks,
} from "./newsletter/issue.ts";
export { unsubscribePageUrl } from "./newsletter/links.ts";
export {
	linkConfirmedReader,
	memberNewsletter,
	updateMemberNewsletter,
} from "./newsletter/members.ts";
export {
	newsletterProvider,
	providerBlocker,
} from "./newsletter/provider.ts";
export { providerEventOf } from "./newsletter/provider-event-body.ts";
export { applyProviderEvent } from "./newsletter/provider-events.ts";
export { accountIncludesDaily } from "./newsletter/reader-state.ts";
export { removeReader } from "./newsletter/reader-writes.ts";
export {
	confirmReader,
	readerPreferences,
	subscribeReader,
	unsubscribeReader,
	unsubscribeStatus,
	updateReaderPreferences,
} from "./newsletter/readers.ts";
export {
	dailyIncluded,
	ensureIssueDraft,
	haltIssue,
	previewIssueHtml,
	resumeSends,
	settleSends,
	startIssueSend,
} from "./newsletter/run.ts";
export {
	newsletterTick,
	startNewsletterScheduler,
} from "./newsletter/scheduler.ts";
export { NewsletterSendError } from "./newsletter/send-error.ts";
export { issueDetail, newsletterOverview } from "./newsletter/stats.ts";
export {
	listSubscribers,
	subscribersCsv,
} from "./newsletter/stats-subscribers.ts";
export {
	type RenderedIssue,
	type RenderLinks,
	renderIssue,
	TEMPLATE_VERSION,
} from "./newsletter/template.ts";
export { listedTestAddress } from "./newsletter/test-recipients.ts";
export { sendIssueTest } from "./newsletter/test-send.ts";
export { runNewsletterTick, type TickReport } from "./newsletter/tick.ts";
export * from "./outlets/index.ts";
export * from "./references/index.ts";
export {
	backfillImages,
	enqueue,
	runJob,
} from "./runner.ts";
export * from "./skills/index.ts";
