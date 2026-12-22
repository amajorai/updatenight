"use client";

import { ScrapeView } from "@updatenight/ui/components/admin/scrape/scrape-view";
import type { ScrapeApi } from "@updatenight/ui/lib/admin/scrape";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	fetchAutoScrapeStatus,
	fetchImageBackfillStats,
	fetchScrapeStatus,
	getJobStatus,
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
} from "./actions";

const api = guardActions<ScrapeApi>({
	autoScrape: { status: fetchAutoScrapeStatus, run: runAutoScrapeNow },
	backfillImages: runImageBackfill,
	backfillStats: fetchImageBackfillStats,
	fetchStatus: fetchScrapeStatus,
	importComponentLibrary,
	jobStatus: getJobStatus,
	purge: purgeRawSources,
	// The status loads when Refresh is pressed.
	statusOnOpen: false,
	sources: {
		github: { import: importGithubStars, trigger: triggerGithubScrape },
		discord: { import: importDiscord, trigger: triggerDiscordScrape },
		telegram: { import: importTelegram, trigger: triggerTelegramScrape },
	},
	submitText: submitTextPaste,
});

export function ScrapeClient() {
	return <ScrapeView api={api} />;
}
