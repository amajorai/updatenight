import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import {
	fetchScrapeStatus,
	importDiscord,
	importGithubStars,
	importTelegram,
	triggerDiscordScrape,
	triggerGithubScrape,
	triggerTelegramScrape,
} from "@/routes/admin.scrape";
import { ImageBackfillSection, PurgeSection, TextPasteSection } from "./scrape-sections";
import {
	BatchImportFeedback,
	type BatchImportResult,
	ImportCountSelect,
	jobStatusVariant,
	type TriggerResult,
} from "./scrape-shared";

// ─── ScrapeAdmin ─────────────────────────────────────────────────────────────

export const SCRAPE_STATUS_KEY = ["admin", "scrape-status"] as const;

export function ScrapeAdmin() {
	const queryClient = useQueryClient();

	const { data: scrapeStatus, isFetching: loadingStatus, refetch } = useQuery({
		queryKey: SCRAPE_STATUS_KEY,
		queryFn: () => fetchScrapeStatus(),
	});

	const [githubCount, setGithubCount] = React.useState(1);
	const [githubResult, setGithubResult] = React.useState<BatchImportResult | null>(null);
	const [githubError, setGithubError] = React.useState<string | null>(null);
	const [importing, setImporting] = React.useState(false);

	const [discordCount, setDiscordCount] = React.useState(1);
	const [discordResult, setDiscordResult] = React.useState<BatchImportResult | null>(null);
	const [discordError, setDiscordError] = React.useState<string | null>(null);
	const [importingDiscord, setImportingDiscord] = React.useState(false);

	const [telegramCount, setTelegramCount] = React.useState(1);
	const [telegramResult, setTelegramResult] = React.useState<BatchImportResult | null>(null);
	const [telegramError, setTelegramError] = React.useState<string | null>(null);
	const [importingTelegram, setImportingTelegram] = React.useState(false);

	const [triggering, setTriggering] = React.useState<string | null>(null);
	const [triggerResult, setTriggerResult] = React.useState<(TriggerResult & { kind: string }) | null>(null);

	async function loadStatus() {
		await refetch();
	}

	async function runTrigger(kind: string, fn: () => Promise<TriggerResult>) {
		setTriggering(kind);
		setTriggerResult(null);
		try {
			const r = await fn();
			setTriggerResult({ ...r, kind });
			await queryClient.invalidateQueries({ queryKey: SCRAPE_STATUS_KEY });
		} catch {
			setTriggerResult({ jobId: "", kind });
		} finally {
			setTriggering(null);
		}
	}

	return (
		<div className="max-w-4xl space-y-8 p-4">
			{/* Scrape triggers */}
			<section>
				<h2 className="mb-4 font-medium text-foreground text-sm">Scrape sources</h2>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
						<CardHeader>
							<CardTitle className="text-sm">GitHub stars</CardTitle>
							<CardDescription className="text-xs">
								Imports starred repos directly as entries. Process AI separately.
							</CardDescription>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-2">
							<div className="flex items-center gap-2">
								<ImportCountSelect disabled={importing || triggering !== null} onChange={setGithubCount} value={githubCount} />
								<Button
									disabled={importing || triggering !== null}
									onClick={async () => {
										setImporting(true);
										setGithubResult(null);
										setGithubError(null);
										try {
											const r = await importGithubStars({ data: { count: githubCount } });
											setGithubResult(r);
										} catch (err) {
											setGithubError(String(err));
										} finally {
											setImporting(false);
										}
									}}
									size="sm"
									variant="outline"
								>
									{importing ? "Importing…" : "Import"}
								</Button>
								<Button
									disabled={triggering !== null}
									onClick={() => runTrigger("github", triggerGithubScrape)}
									size="sm"
								>
									{triggering === "github" ? "Running…" : "Scrape all"}
								</Button>
							</div>
							<BatchImportFeedback error={githubError} result={githubResult} />
						</CardFooter>
					</Card>

					<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
						<CardHeader>
							<CardTitle className="text-sm">Discord</CardTitle>
							<CardDescription className="text-xs">
								Pulls URLs from configured channels. Imports as entries for later processing.
							</CardDescription>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-2">
							<div className="flex items-center gap-2">
								<ImportCountSelect disabled={importingDiscord || triggering !== null} onChange={setDiscordCount} value={discordCount} />
								<Button
									disabled={importingDiscord || triggering !== null}
									onClick={async () => {
										setImportingDiscord(true);
										setDiscordResult(null);
										setDiscordError(null);
										try {
											const r = await importDiscord({ data: { count: discordCount } });
											setDiscordResult(r);
										} catch (err) {
											setDiscordError(String(err));
										} finally {
											setImportingDiscord(false);
										}
									}}
									size="sm"
									variant="outline"
								>
									{importingDiscord ? "Importing…" : "Import"}
								</Button>
								<Button
									disabled={triggering !== null}
									onClick={() => runTrigger("discord", triggerDiscordScrape)}
									size="sm"
								>
									{triggering === "discord" ? "Running…" : "Scrape all"}
								</Button>
							</div>
							<BatchImportFeedback error={discordError} result={discordResult} />
						</CardFooter>
					</Card>

					<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
						<CardHeader>
							<CardTitle className="text-sm">Telegram</CardTitle>
							<CardDescription className="text-xs">
								Fetches last 7 days from the relay. Imports as entries for later processing.
							</CardDescription>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-2">
							<div className="flex items-center gap-2">
								<ImportCountSelect disabled={importingTelegram || triggering !== null} onChange={setTelegramCount} value={telegramCount} />
								<Button
									disabled={importingTelegram || triggering !== null}
									onClick={async () => {
										setImportingTelegram(true);
										setTelegramResult(null);
										setTelegramError(null);
										try {
											const r = await importTelegram({ data: { count: telegramCount } });
											setTelegramResult(r);
										} catch (err) {
											setTelegramError(String(err));
										} finally {
											setImportingTelegram(false);
										}
									}}
									size="sm"
									variant="outline"
								>
									{importingTelegram ? "Importing…" : "Import"}
								</Button>
								<Button
									disabled={triggering !== null}
									onClick={() => runTrigger("telegram", triggerTelegramScrape)}
									size="sm"
								>
									{triggering === "telegram" ? "Running…" : "Scrape all"}
								</Button>
							</div>
							<BatchImportFeedback error={telegramError} result={telegramResult} />
						</CardFooter>
					</Card>
				</div>

				{triggerResult && (
					<div className="mt-3 rounded-md border border-border bg-muted p-3 text-muted-foreground text-xs">
						<span className="font-medium text-foreground">{triggerResult.kind}</span> job started
						{triggerResult.total !== undefined && ` · ${triggerResult.total} URLs`}
						{triggerResult.newUrls !== undefined && ` · ${triggerResult.newUrls} new`}
						{" — processing in background. Hit Refresh to check."}
					</div>
				)}
			</section>

			{/* Status */}
			<section>
				<div className="mb-4 flex items-center gap-3">
					<h2 className="font-medium text-foreground text-sm">Import status</h2>
					<Button disabled={loadingStatus} onClick={loadStatus} size="sm" variant="outline">
						{loadingStatus ? "Loading…" : "Refresh"}
					</Button>
				</div>
				{!scrapeStatus ? (
					<p className="text-muted-foreground text-xs">{loadingStatus ? "Loading…" : "—"}</p>
				) : (
					<Card size="sm" className="bg-foreground/[0.03] shadow-none ring-0">
						<CardHeader>
							<div className="grid grid-cols-2 gap-6 text-xs sm:grid-cols-3">
								<div>
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Raw sources</p>
									{Object.keys(scrapeStatus.rawSources).length === 0 && <p className="text-muted-foreground">none</p>}
									{Object.entries(scrapeStatus.rawSources).map(([kind, counts]) => (
										<div className="mb-1" key={kind}>
											<span className="text-foreground">{kind}</span>
											<div className="ml-2 text-muted-foreground">
												<span className="text-emerald-500">{counts.processed} done</span>
												{" / "}
												<span className="text-muted-foreground">{counts.unprocessed} pending</span>
											</div>
										</div>
									))}
								</div>
								<div>
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Entries</p>
									{Object.keys(scrapeStatus.entries).length === 0 && <p className="text-muted-foreground">none</p>}
									{Object.entries(scrapeStatus.entries).map(([s, n]) => (
										<p key={s}><span className="text-muted-foreground">{s}:</span> {n}</p>
									))}
								</div>
								<div>
									<p className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">News</p>
									{Object.keys(scrapeStatus.news).length === 0 && <p className="text-muted-foreground">none</p>}
									{Object.entries(scrapeStatus.news).map(([s, n]) => (
										<p key={s}><span className="text-muted-foreground">{s}:</span> {n}</p>
									))}
								</div>
							</div>
						</CardHeader>
						{scrapeStatus.recentJobs.length > 0 && (
							<CardFooter className="flex-col items-start gap-2">
								<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">Recent jobs</p>
								<div className="w-full space-y-1.5">
									{scrapeStatus.recentJobs.map((j) => (
										<div className="flex items-center gap-2 text-xs" key={j.id}>
											<Badge variant={jobStatusVariant(j.status)}>{j.status}</Badge>
											<span className="text-muted-foreground">{j.sourceKind}</span>
											<span>{j.extractedCount}/{j.inputSize} extracted</span>
											{j.errors.length > 0 && (
												<span className="text-destructive" title={j.errors[0]}>
													{j.errors.length} error{j.errors.length > 1 ? "s" : ""}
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

			{/* Text paste */}
			<TextPasteSection />

			{/* Image backfill */}
			<ImageBackfillSection />

			<PurgeSection />
		</div>
	);
}
