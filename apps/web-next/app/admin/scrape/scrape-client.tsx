"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { Textarea } from "@updatenight/ui/components/textarea";
import { type FormEvent, memo, useEffect, useState } from "react";
import { sileo } from "sileo";
import type { BatchImportResult, TriggerResult } from "./actions";
import {
	fetchImageBackfillStats,
	fetchScrapeStatus,
	getTextPasteJobStatus,
	importDiscord,
	importGithubStars,
	importTelegram,
	purgeRawSources,
	runImageBackfill,
	submitTextPaste,
	triggerDiscordScrape,
	triggerGithubScrape,
	triggerTelegramScrape,
} from "./actions";

// ─── Types ───────────────────────────────────────────────────────────────────

type ScrapeStatus = Awaited<ReturnType<typeof fetchScrapeStatus>>;

const IMPORT_PRESETS = [1, 10, 50, 100, 200] as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function jobStatusVariant(status: string) {
	if (status === "done") {
		return "secondary" as const;
	}
	if (status === "running") {
		return "default" as const;
	}
	if (status === "failed") {
		return "destructive" as const;
	}
	return "outline" as const;
}

function pasteStatusClass(status: "queued" | "running" | "done" | "failed") {
	if (status === "failed") {
		return "border-destructive/30 bg-destructive/10 text-destructive";
	}
	if (status === "done") {
		return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
	}
	return "border-border bg-muted text-muted-foreground";
}

function ImportCountSelect({
	value,
	onChange,
	disabled,
}: {
	value: number;
	onChange: (n: number) => void;
	disabled: boolean;
}) {
	return (
		<div className="flex items-center gap-0.5">
			{IMPORT_PRESETS.map((n) => (
				<Button
					className={`min-w-[28px] rounded-sm ${
						value === n
							? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
							: "text-foreground/40"
					}`}
					disabled={disabled}
					key={n}
					onClick={() => onChange(n)}
					size="xs"
					variant="ghost"
				>
					{n}
				</Button>
			))}
		</div>
	);
}

function BatchImportFeedback({
	result,
	error,
}: {
	result: BatchImportResult | null;
	error: string | null;
}) {
	if (!(result || error)) {
		return null;
	}
	const failed = !!error;
	return (
		<div
			className={`rounded-md border p-2 text-xs ${
				failed
					? "border-destructive/30 bg-destructive/10 text-destructive"
					: "border-border bg-muted text-muted-foreground"
			}`}
		>
			{error && <p>{error}</p>}
			{result && (
				<span>
					{result.imported} imported
					{result.skipped > 0 && `, ${result.skipped} skipped`}
					{result.errors.length > 0 && (
						<span className="text-destructive">
							{" "}
							· {result.errors.length} error
							{result.errors.length > 1 ? "s" : ""}
						</span>
					)}
				</span>
			)}
		</div>
	);
}

// ─── PurgeSection ─────────────────────────────────────────────────────────────

const PURGE_KINDS = ["github", "discord", "telegram", "text-paste"] as const;

function PurgeSection() {
	const [purging, setPurging] = useState<string | null>(null);

	async function purge(kind: string, processed: string, label: string) {
		// biome-ignore lint/suspicious/noAlert: admin-only tool
		if (!window.confirm(`Purge ${label}?`)) {
			return;
		}
		setPurging(`${kind}-${processed}`);
		try {
			const result = await purgeRawSources(kind, processed);
			sileo.success({ title: `Purged ${result.deleted} sources` });
		} catch {
			sileo.error({ title: "Purge failed" });
		} finally {
			setPurging(null);
		}
	}

	return (
		<section>
			<h2 className="mb-4 font-medium text-foreground text-sm">Raw sources</h2>
			<p className="mb-3 text-muted-foreground text-xs">
				Dedup table — processed URLs won&apos;t be re-scraped. Use these buttons
				to purge entries.
			</p>
			<div className="flex flex-wrap gap-2">
				{PURGE_KINDS.map((kind) => (
					<Button
						className="border-destructive/40 text-destructive hover:bg-destructive/10"
						disabled={purging !== null}
						key={kind}
						onClick={() => purge(kind, "true", `processed ${kind} sources`)}
						size="sm"
						variant="outline"
					>
						{purging === `${kind}-true`
							? "Purging…"
							: `Purge processed ${kind}`}
					</Button>
				))}
				<Button
					className="border-destructive/40 text-destructive hover:bg-destructive/10"
					disabled={purging !== null}
					onClick={() => purge("all", "all", "ALL raw sources")}
					size="sm"
					variant="outline"
				>
					{purging === "all-all" ? "Purging…" : "Purge all"}
				</Button>
			</div>
		</section>
	);
}

// ─── TextPasteSection ─────────────────────────────────────────────────────────

const URL_DETECT_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

interface PasteJobStatus {
	errors?: string[];
	extractedCount?: number;
	status: "queued" | "running" | "done" | "failed";
}

const TextPasteSection = memo(function TextPasteSection() {
	const [text, setText] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [jobId, setJobId] = useState<string | null>(null);
	const [jobStatus, setJobStatus] = useState<PasteJobStatus | null>(null);

	const detectedUrls = [...new Set(text.match(URL_DETECT_RE) ?? [])];

	useEffect(() => {
		if (!jobId) {
			return;
		}
		const id = setInterval(async () => {
			try {
				const s = await getTextPasteJobStatus(jobId);
				if (!s) {
					return;
				}
				setJobStatus(s);
				if (s.status === "done" || s.status === "failed") {
					clearInterval(id);
				}
			} catch {
				// ignore transient poll errors
			}
		}, 2000);
		return () => clearInterval(id);
	}, [jobId]);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		if (!text.trim()) {
			return;
		}
		setSubmitting(true);
		setJobId(null);
		setJobStatus(null);
		try {
			const r = await submitTextPaste(text);
			setJobId(r.jobId);
			setJobStatus({ status: "queued" });
			setText("");
		} catch (err) {
			sileo.error({
				title: err instanceof Error ? err.message : "Submit failed",
			});
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<section>
			<h2 className="mb-4 font-medium text-foreground text-sm">Text paste</h2>
			<form className="space-y-3" onSubmit={handleSubmit}>
				<Textarea
					className="resize-y font-mono text-xs"
					onChange={(e) => setText(e.target.value)}
					placeholder="Paste any text containing URLs — each URL is extracted and queued."
					rows={6}
					value={text}
				/>
				{detectedUrls.length > 0 && (
					<p className="text-muted-foreground text-xs">
						{detectedUrls.length} URL{detectedUrls.length === 1 ? "" : "s"}{" "}
						detected
					</p>
				)}
				{jobStatus && (
					<div
						className={`rounded-md border p-3 text-xs ${pasteStatusClass(jobStatus.status)}`}
					>
						{jobStatus.status === "queued" &&
							"Queued — processing in background…"}
						{jobStatus.status === "running" && "Running…"}
						{jobStatus.status === "done" &&
							`Done. ${jobStatus.extractedCount ?? 0} new entries extracted.`}
						{jobStatus.status === "failed" &&
							`Failed. ${(jobStatus.errors ?? []).join(", ")}`}
					</div>
				)}
				<Button
					disabled={submitting || detectedUrls.length === 0}
					size="sm"
					type="submit"
				>
					{submitting
						? "Submitting…"
						: `Queue${
								detectedUrls.length > 0
									? ` ${detectedUrls.length} URL${detectedUrls.length === 1 ? "" : "s"}`
									: ""
							}`}
				</Button>
			</form>
		</section>
	);
});

// ─── ImageBackfillSection ─────────────────────────────────────────────────────

const BACKFILL_PRESETS = [5, 10, 25, 50] as const;

const ImageBackfillSection = memo(function ImageBackfillSection() {
	const [stats, setStats] = useState<{
		total: number;
		missingOg: number;
		missingShot: number;
	} | null>(null);
	const [limit, setLimit] = useState(10);
	const [running, setRunning] = useState(false);
	const [result, setResult] = useState<{
		processed: number;
		updated: number;
		errors: number;
	} | null>(null);

	useEffect(() => {
		fetchImageBackfillStats()
			.then(setStats)
			.catch(() => null);
	}, []);

	async function run() {
		setRunning(true);
		setResult(null);
		try {
			const r = await runImageBackfill(limit);
			setResult(r);
			const s = await fetchImageBackfillStats();
			setStats(s);
		} catch (err) {
			sileo.error({
				title: err instanceof Error ? err.message : "Backfill failed",
			});
		} finally {
			setRunning(false);
		}
	}

	return (
		<section>
			<h2 className="mb-4 font-medium text-foreground text-sm">
				Image backfill
			</h2>
			{stats && (
				<p className="mb-3 text-muted-foreground text-xs">
					{stats.total} entries ·{" "}
					<span className="text-muted-foreground">
						{stats.missingOg} missing OG
					</span>{" "}
					·{" "}
					<span className="text-muted-foreground">
						{stats.missingShot} missing screenshot
					</span>
				</p>
			)}
			<p className="mb-3 text-muted-foreground text-xs">
				Retries image capture for entries missing OG images or screenshots.
				GitHub repos fall back to social preview if site screenshot fails.
			</p>
			<div className="flex items-center gap-2">
				<div className="flex items-center gap-0.5">
					{BACKFILL_PRESETS.map((n) => (
						<Button
							className={`min-w-[28px] rounded-sm ${
								limit === n
									? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
									: "text-foreground/40"
							}`}
							disabled={running}
							key={n}
							onClick={() => setLimit(n)}
							size="xs"
							variant="ghost"
						>
							{n}
						</Button>
					))}
				</div>
				<Button disabled={running} onClick={run} size="sm" variant="outline">
					{running ? "Running…" : "Backfill"}
				</Button>
			</div>
			{result && (
				<div className="mt-2 rounded-md border border-border bg-muted p-2 text-muted-foreground text-xs">
					{result.processed} checked ·{" "}
					<span className="text-emerald-400">{result.updated} updated</span>
					{result.errors > 0 && (
						<span className="text-destructive"> · {result.errors} errors</span>
					)}
				</div>
			)}
		</section>
	);
});

// ─── Source card sub-component to reduce ScrapeClient complexity ──────────────

interface SourceCardProps {
	count: number;
	description: string;
	error: string | null;
	importing: boolean;
	kind: string;
	onCountChange: (n: number) => void;
	onImport: () => Promise<void>;
	onScrapeAll: () => void;
	result: BatchImportResult | null;
	title: string;
	triggering: string | null;
}

function SourceCard({
	title,
	description,
	count,
	importing,
	triggering,
	kind,
	result,
	error,
	onCountChange,
	onImport,
	onScrapeAll,
}: SourceCardProps) {
	const busy = importing || triggering !== null;
	return (
		<Card className="bg-foreground/[0.03] shadow-none ring-0" size="sm">
			<CardHeader>
				<CardTitle className="text-sm">{title}</CardTitle>
				<CardDescription className="text-xs">{description}</CardDescription>
			</CardHeader>
			<CardFooter className="flex-col items-start gap-2">
				<div className="flex items-center gap-2">
					<ImportCountSelect
						disabled={busy}
						onChange={onCountChange}
						value={count}
					/>
					<Button
						disabled={busy}
						onClick={onImport}
						size="sm"
						variant="outline"
					>
						{importing ? "Importing…" : "Import"}
					</Button>
					<Button
						disabled={triggering !== null}
						onClick={onScrapeAll}
						size="sm"
					>
						{triggering === kind ? "Running…" : "Scrape all"}
					</Button>
				</div>
				<BatchImportFeedback error={error} result={result} />
			</CardFooter>
		</Card>
	);
}

// ─── ScrapeClient ─────────────────────────────────────────────────────────────

const SCRAPE_STATUS_INITIAL: ScrapeStatus = {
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
	const [githubResult, setGithubResult] = useState<BatchImportResult | null>(
		null
	);
	const [githubError, setGithubError] = useState<string | null>(null);
	const [importing, setImporting] = useState(false);

	const [discordCount, setDiscordCount] = useState(1);
	const [discordResult, setDiscordResult] = useState<BatchImportResult | null>(
		null
	);
	const [discordError, setDiscordError] = useState<string | null>(null);
	const [importingDiscord, setImportingDiscord] = useState(false);

	const [telegramCount, setTelegramCount] = useState(1);
	const [telegramResult, setTelegramResult] =
		useState<BatchImportResult | null>(null);
	const [telegramError, setTelegramError] = useState<string | null>(null);
	const [importingTelegram, setImportingTelegram] = useState(false);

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
		<div className="max-w-4xl space-y-8 p-4">
			{/* Scrape triggers */}
			<section>
				<h2 className="mb-4 font-medium text-foreground text-sm">
					Scrape sources
				</h2>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<SourceCard
						count={githubCount}
						description="Imports starred repos directly as entries. Process AI separately."
						error={githubError}
						importing={importing}
						kind="github"
						onCountChange={setGithubCount}
						onImport={async () => {
							setImporting(true);
							setGithubResult(null);
							setGithubError(null);
							try {
								setGithubResult(await importGithubStars(githubCount));
							} catch (err) {
								setGithubError(String(err));
							} finally {
								setImporting(false);
							}
						}}
						onScrapeAll={() => runTrigger("github", triggerGithubScrape)}
						result={githubResult}
						title="GitHub stars"
						triggering={triggering}
					/>
					<SourceCard
						count={discordCount}
						description="Pulls URLs from configured channels. Imports as entries for later processing."
						error={discordError}
						importing={importingDiscord}
						kind="discord"
						onCountChange={setDiscordCount}
						onImport={async () => {
							setImportingDiscord(true);
							setDiscordResult(null);
							setDiscordError(null);
							try {
								setDiscordResult(await importDiscord(discordCount));
							} catch (err) {
								setDiscordError(String(err));
							} finally {
								setImportingDiscord(false);
							}
						}}
						onScrapeAll={() => runTrigger("discord", triggerDiscordScrape)}
						result={discordResult}
						title="Discord"
						triggering={triggering}
					/>
					<SourceCard
						count={telegramCount}
						description="Fetches last 7 days from the relay. Imports as entries for later processing."
						error={telegramError}
						importing={importingTelegram}
						kind="telegram"
						onCountChange={setTelegramCount}
						onImport={async () => {
							setImportingTelegram(true);
							setTelegramResult(null);
							setTelegramError(null);
							try {
								setTelegramResult(await importTelegram(telegramCount));
							} catch (err) {
								setTelegramError(String(err));
							} finally {
								setImportingTelegram(false);
							}
						}}
						onScrapeAll={() => runTrigger("telegram", triggerTelegramScrape)}
						result={telegramResult}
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
						{" — processing in background. Hit Refresh to check."}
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
					<p className="text-muted-foreground text-xs">—</p>
				) : (
					<Card className="bg-foreground/[0.03] shadow-none ring-0" size="sm">
						<CardHeader>
							<div className="grid grid-cols-2 gap-6 text-xs sm:grid-cols-3">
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

			{/* Text paste */}
			<TextPasteSection />

			{/* Image backfill */}
			<ImageBackfillSection />

			<PurgeSection />
		</div>
	);
}
