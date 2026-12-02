import { ScrapeView } from "@updatenight/ui/components/admin/scrape/scrape-view";
import type { Metadata } from "next";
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

export const metadata: Metadata = { title: "Admin - Scrape" };

export default function AdminScrapePage() {
	return (
		<ScrapeView
			api={{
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
			}}
		/>
	);
}
