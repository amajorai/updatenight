"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { Card, CardFooter, CardHeader } from "@updatenight/ui/components/card";
import { useState } from "react";
import type { PipelineCounts, TriggerResult } from "./actions";
import {
	fetchScrapeStatus,
	importDiscord,
	importGithubStars,
	importTelegram,
	triggerDiscordScrape,
	triggerGithubScrape,
	triggerTelegramScrape,
} from "./actions";
import {
	ComponentLibraryImportSection,
	ImageBackfillSection,
	PurgeSection,
	TextPasteSection,
} from "./scrape-sections";
import { jobStatusVariant, SourceCard, useImportJob } from "./scrape-shared";

// ─── Types ───────────────────────────────────────────────────────────────────

type ScrapeStatus = Awaited<ReturnType<typeof fetchScrapeStatus>>;

// ─── ScrapeClient ─────────────────────────────────────────────────────────────

const PIPELINE_ROWS: [keyof PipelineCounts, string][] = [
	["ingested", "links"],
	["waitingTriage", "waiting to sort"],
	["catalog", "sorted as catalog"],
	["news", "sorted as news"],
	["skipped", "skipped"],
	["extracted", "entries written"],
	["newsWritten", "news written"],
	["waitingExtract", "waiting for entry"],
	["waitingNews", "waiting for news"],
	["failed", "failed"],
];

const SCRAPE_STATUS_INITIAL: ScrapeStatus = {
	pipeline: null,
	rawSources: {},
	entries: {},
	news: {},
	recentJobs: [],
};

export function ScrapeClient() {
	const [scrapeStatus, setScrapeStatus] = useState<ScrapeStatus>(
		SCRAPE_STATUS_INITIAL
	);
	const [loadingStatus, setLoadingStatus] = useState(false);

	const [githubCount, setGithubCount] = useState(1);
	const github = useImportJob();

	const [discordCount, setDiscordCount] = useState(1);
	const discord = useImportJob();

	const [telegramCount, setTelegramCount] = useState(1);
	const telegram = useImportJob();

	const [triggering, setTriggering] = useState<string | null>(null);
	const [triggerResult, setTriggerResult] = useState<
		(TriggerResult & { kind: string }) | null
	>(null);

	async function loadStatus() {
		setLoadingStatus(true);
		try {
			const s = await fetchScrapeStatus();
			setScrapeStatus(s);
		} finally {
			setLoadingStatus(false);
		}
	}

	async function runTrigger(kind: string, fn: () => Promise<TriggerResult>) {
		setTriggering(kind);
		setTriggerResult(null);
		try {
			const r = await fn();
			setTriggerResult({ ...r, kind });
			const s = await fetchScrapeStatus();
			setScrapeStatus(s);
		} catch {
			setTriggerResult({ jobId: "", kind });
		} finally {
			setTriggering(null);
		}
	}

	return (
		<div className="space-y-8 p-4">
			{/* Scrape triggers */}
			<section>
				<h2 className="mb-4 font-medium text-foreground text-sm">
					Scrape sources
				</h2>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<SourceCard
						count={githubCount}
						description="Imports starred repos directly as entries. Process AI separately."
						importing={github.importing}
						jobStatus={github.status}
						kind="github"
						onCountChange={setGithubCount}
						onImport={async () => {
							try {
								const { jobId } = await importGithubStars(githubCount);
								github.start(jobId);
							} catch (err) {
								github.fail(err instanceof Error ? err.message : String(err));
							}
						}}
						onScrapeAll={() => runTrigger("github", triggerGithubScrape)}
						title="GitHub stars"
						triggering={triggering}
					/>
					<SourceCard
						count={discordCount}
						description="Reads the full history of the configured channels, then sorts links with Claude into entries and news."
						importing={discord.importing}
						jobStatus={discord.status}
						kind="discord"
						onCountChange={setDiscordCount}
						onImport={async () => {
							try {
								const { jobId } = await importDiscord(discordCount);
								discord.start(jobId);
							} catch (err) {
								discord.fail(err instanceof Error ? err.message : String(err));
							}
						}}
						onScrapeAll={() => runTrigger("discord", triggerDiscordScrape)}
						title="Discord"
						triggering={triggering}
					/>
					<SourceCard
						count={telegramCount}
						description="Reads everything the relay holds (90 days), then sorts links with Claude into entries and news."
						importing={telegram.importing}
						jobStatus={telegram.status}
						kind="telegram"
						onCountChange={setTelegramCount}
						onImport={async () => {
							try {
								const { jobId } = await importTelegram(telegramCount);
								telegram.start(jobId);
							} catch (err) {
								telegram.fail(err instanceof Error ? err.message : String(err));
							}
						}}
						onScrapeAll={() => runTrigger("telegram", triggerTelegramScrape)}
						title="Telegram"
						triggering={triggering}
					/>
				</div>

				{triggerResult && (
					<div className="mt-3 rounded-md border border-border bg-muted p-3 text-muted-foreground text-xs">
						<span className="font-medium text-foreground">
							{triggerResult.kind}
						</span>{" "}
						job started
						{triggerResult.total !== undefined &&
							` · ${triggerResult.total} URLs`}
						{triggerResult.newUrls !== undefined &&
							` · ${triggerResult.newUrls} new`}
						{". Processing in the background. Refresh to check."}
					</div>
				)}
			</section>

			{/* Status */}
			<section>
				<div className="mb-4 flex items-center gap-3">
					<h2 className="font-medium text-foreground text-sm">Import status</h2>
					<Button
						disabled={loadingStatus}
						onClick={loadStatus}
						size="sm"
						variant="outline"
					>
						{loadingStatus ? "Loading…" : "Refresh"}
					</Button>
				</div>
				{Object.keys(scrapeStatus.rawSources).length === 0 && !loadingStatus ? (
					<p className="text-muted-foreground text-xs">None</p>
				) : (
					<Card className="bg-foreground/[0.03] shadow-none ring-0" size="sm">
						<CardHeader>
							<div className="grid grid-cols-2 gap-6 text-xs sm:grid-cols-4">
								<div>
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">
										Raw sources
									</p>
									{Object.keys(scrapeStatus.rawSources).length === 0 && (
										<p className="text-muted-foreground">none</p>
									)}
									{Object.entries(scrapeStatus.rawSources).map(
										([kind, counts]) => (
											<div className="mb-1" key={kind}>
												<span className="text-foreground">{kind}</span>
												<div className="ml-2 text-muted-foreground">
													<span className="text-emerald-500">
														{counts.processed} done
													</span>
													{" / "}
													<span className="text-muted-foreground">
														{counts.unprocessed} pending
													</span>
												</div>
											</div>
										)
									)}
								</div>
								<div>
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">
										Pipeline
									</p>
									{scrapeStatus.pipeline ? (
										PIPELINE_ROWS.map(([key, label]) => (
											<p key={key}>
												<span className="text-muted-foreground">{label}</span>{" "}
												<span
													className={
														key === "failed" && scrapeStatus.pipeline?.failed
															? "text-destructive"
															: undefined
													}
												>
													{scrapeStatus.pipeline?.[key] ?? 0}
												</span>
											</p>
										))
									) : (
										<p className="text-muted-foreground">none</p>
									)}
								</div>
								<div>
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">
										Entries
									</p>
									{Object.keys(scrapeStatus.entries).length === 0 && (
										<p className="text-muted-foreground">none</p>
									)}
									{Object.entries(scrapeStatus.entries).map(([s, n]) => (
										<p key={s}>
											<span className="text-muted-foreground">{s}:</span> {n}
										</p>
									))}
								</div>
								<div>
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">
										News
									</p>
									{Object.keys(scrapeStatus.news).length === 0 && (
										<p className="text-muted-foreground">none</p>
									)}
									{Object.entries(scrapeStatus.news).map(([s, n]) => (
										<p key={s}>
											<span className="text-muted-foreground">{s}:</span> {n}
										</p>
									))}
								</div>
							</div>
						</CardHeader>
						{scrapeStatus.recentJobs.length > 0 && (
							<CardFooter className="flex-col items-start gap-2">
								<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
									Recent jobs
								</p>
								<div className="w-full space-y-1.5">
									{scrapeStatus.recentJobs.map((j) => (
										<div className="flex items-center gap-2 text-xs" key={j.id}>
											<Badge variant={jobStatusVariant(j.status)}>
												{j.status}
											</Badge>
											<span className="text-muted-foreground">
												{j.sourceKind}
											</span>
											<span>
												{j.extractedCount}/{j.inputSize} extracted
											</span>
											{j.errors.length > 0 && (
												<span className="text-destructive" title={j.errors[0]}>
													{j.errors.length} error
													{j.errors.length > 1 ? "s" : ""}
												</span>
											)}
										</div>
									))}
								</div>
							</CardFooter>
						)}
					</Card>
				)}
			</section>

			<ComponentLibraryImportSection />

			{/* Text paste */}
			<TextPasteSection />

			{/* Image backfill */}
			<ImageBackfillSection />

			<PurgeSection />
		</div>
	);
}
