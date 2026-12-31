"use client";

import { ScrapeView } from "@updatenight/ui/components/admin/scrape/scrape-view";
import { orThrow } from "@updatenight/ui/lib/admin/action-result";
import type { ScrapeApi } from "@updatenight/ui/lib/admin/scrape";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	type BackfillResult,
	fetchAutoScrapeStatus,
	fetchImageBackfillStats,
	fetchScrapeStatus,
	getJobStatus,
	type ImportJob,
	importComponentLibrary,
	importDiscord,
	importGithubStars,
	importTelegram,
	purgeRawSources,
	runAutoScrapeNow,
	runImageBackfill,
	submitTextPaste,
	type TextPasteJob,
	type TriggerResult,
	triggerDiscordScrape,
	triggerGithubScrape,
	triggerTelegramScrape,
} from "./actions";

// The writes, each asking for the second step when the API wants one. They
// report a failure; the page wants it thrown, which the browser does here.
const writes = guardActions({
	importComponentLibrary,
	importDiscord,
	importGithubStars,
	importTelegram,
	purgeRawSources,
	runAutoScrapeNow,
	runImageBackfill,
	submitTextPaste,
	triggerDiscordScrape,
	triggerGithubScrape,
	triggerTelegramScrape,
});

const importJob = async (call: ReturnType<typeof importDiscord>) =>
	orThrow<ImportJob>(await call, "The import did not start");
const triggerJob = async (call: ReturnType<typeof triggerDiscordScrape>) =>
	orThrow<TriggerResult>(await call, "Try again in a moment.");

const api: ScrapeApi = {
	autoScrape: {
		status: fetchAutoScrapeStatus,
		run: () => importJob(writes.runAutoScrapeNow()),
	},
	backfillImages: async (limit) =>
		orThrow<BackfillResult>(
			await writes.runImageBackfill(limit),
			"Backfill failed"
		),
	backfillStats: fetchImageBackfillStats,
	fetchStatus: fetchScrapeStatus,
	importComponentLibrary: (input) =>
		importJob(writes.importComponentLibrary(input)),
	jobStatus: getJobStatus,
	purge: async (kind, processed) =>
		orThrow<{ deleted: number }>(
			await writes.purgeRawSources(kind, processed),
			"Purge failed"
		),
	// The status loads when Refresh is pressed.
	statusOnOpen: false,
	sources: {
		github: {
			import: (count) => importJob(writes.importGithubStars(count)),
			trigger: () => triggerJob(writes.triggerGithubScrape()),
		},
		discord: {
			import: (count) => importJob(writes.importDiscord(count)),
			trigger: () => triggerJob(writes.triggerDiscordScrape()),
		},
		telegram: {
			import: (count) => importJob(writes.importTelegram(count)),
			trigger: () => triggerJob(writes.triggerTelegramScrape()),
		},
	},
	submitText: async (text) =>
		orThrow<TextPasteJob>(await writes.submitTextPaste(text), "Submit failed"),
};

export function ScrapeClient() {
	return <ScrapeView api={api} />;
}
