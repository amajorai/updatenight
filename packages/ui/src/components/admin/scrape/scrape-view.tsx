"use client";

import { useQuery } from "@tanstack/react-query";
import {
	AdminNotice,
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { AutoScrapeSection } from "@updatenight/ui/components/admin/scrape/auto-scrape-section";
import { ComponentLibraryImportSection } from "@updatenight/ui/components/admin/scrape/component-library-import";
import {
	ImageBackfillSection,
	PurgeSection,
	TextPasteSection,
} from "@updatenight/ui/components/admin/scrape/scrape-sections";
import { SourceCard } from "@updatenight/ui/components/admin/scrape/scrape-shared";
import { ScrapeStatusCard } from "@updatenight/ui/components/admin/scrape/scrape-status";
import { Button } from "@updatenight/ui/components/button";
import {
	EMPTY_SCRAPE_STATUS,
	SCRAPE_SOURCES,
	type ScrapeApi,
	startTrigger,
	type TriggerOutcome,
	type TriggerResult,
	triggerNotice,
} from "@updatenight/ui/lib/admin/scrape";
import { useState } from "react";

const SCRAPE_STATUS_KEY = ["admin", "scrape-status"] as const;

export function ScrapeView({ api }: { api: ScrapeApi }) {
	const {
		data: scrapeStatus = EMPTY_SCRAPE_STATUS,
		isFetching: loadingStatus,
		refetch: loadStatus,
	} = useQuery({
		enabled: api.statusOnOpen,
		// Without React Query's context, which a server action cannot send.
		queryFn: () => api.fetchStatus(),
		queryKey: SCRAPE_STATUS_KEY,
	});
	const [triggering, setTriggering] = useState<string | null>(null);
	const [outcome, setOutcome] = useState<TriggerOutcome | null>(null);

	async function runTrigger(
		kind: string,
		trigger: () => Promise<TriggerResult>
	) {
		setTriggering(kind);
		setOutcome(null);
		const next = await startTrigger(kind, trigger);
		setOutcome(next);
		if (next.ok) {
			// A failed read leaves the status as it was; it never throws here.
			await loadStatus();
		}
		setTriggering(null);
	}

	return (
		<AdminPage className="gap-10">
			<AdminPageHeader
				subtitle="Pull new tools and news from news feeds, trending lists, GitHub, Discord and Telegram, and see where each import stands."
				title="Scrape"
			/>
			{api.autoScrape && <AutoScrapeSection api={api.autoScrape} />}
			<section>
				<h2 className="mb-4 font-medium text-foreground text-lg tracking-[-0.01em]">
					Scrape sources
				</h2>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					{SCRAPE_SOURCES.map(({ description, kind, title }) => {
						const source = api.sources[kind];
						return (
							<SourceCard
								description={source.description ?? description}
								key={kind}
								kind={kind}
								onScrapeAll={() => runTrigger(kind, source.trigger)}
								poll={api.jobStatus}
								source={source}
								title={title}
								triggering={triggering}
							/>
						);
					})}
				</div>

				{outcome && (
					<AdminNotice className="mt-3" tone={outcome.ok ? "info" : "warning"}>
						<span className="font-medium">{outcome.kind}</span>{" "}
						{triggerNotice(outcome)}
					</AdminNotice>
				)}
			</section>

			<section>
				<div className="mb-4 flex items-center gap-3">
					<h2 className="font-medium text-foreground text-lg tracking-[-0.01em]">
						Import status
					</h2>
					<Button
						disabled={loadingStatus}
						onClick={() => loadStatus()}
						size="sm"
						variant="secondary"
					>
						{loadingStatus ? "Loading…" : "Refresh"}
					</Button>
				</div>
				{Object.keys(scrapeStatus.rawSources).length === 0 && !loadingStatus ? (
					<p className="text-[15px] text-muted-foreground">None</p>
				) : (
					<ScrapeStatusCard status={scrapeStatus} />
				)}
			</section>

			{api.importComponentLibrary && (
				<ComponentLibraryImportSection
					importLibrary={api.importComponentLibrary}
					poll={api.jobStatus}
				/>
			)}

			<TextPasteSection poll={api.jobStatus} submitText={api.submitText} />

			<ImageBackfillSection
				backfillImages={api.backfillImages}
				backfillStats={api.backfillStats}
			/>

			<PurgeSection purge={api.purge} />
		</AdminPage>
	);
}
