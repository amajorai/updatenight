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
import { Input } from "@updatenight/ui/components/input";
import { Textarea } from "@updatenight/ui/components/textarea";
import { type FormEvent, memo, useEffect, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/src/components/confirm-dialog";
import type { PipelineCounts, TriggerResult } from "./actions";
import {
	fetchImageBackfillStats,
	fetchScrapeStatus,
	getJobStatus,
	importComponentLibrary,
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

function jobStatusClass(status: "queued" | "running" | "done" | "failed") {
	if (status === "failed") {
		return "border-destructive/30 bg-destructive/10 text-destructive";
	}
	if (status === "done") {
		return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
	}
	return "border-border bg-muted text-muted-foreground";
}

interface JobStatus {
	errors?: string[];
	extractedCount?: number;
	status: "queued" | "running" | "done" | "failed";
}

// Tracks a background scrape job, polling its status until it finishes.
function useImportJob() {
	const [status, setStatus] = useState<JobStatus | null>(null);
	const [jobId, setJobId] = useState<string | null>(null);

	useEffect(() => {
		if (!jobId) {
			return;
		}
		const id = setInterval(async () => {
			try {
				const s = await getJobStatus(jobId);
				if (!s) {
					return;
				}
				setStatus(s);
				if (s.status === "done" || s.status === "failed") {
					clearInterval(id);
				}
			} catch {
				// ignore transient poll errors
			}
		}, 2000);
		return () => clearInterval(id);
	}, [jobId]);

	const importing = status?.status === "queued" || status?.status === "running";

	function start(id: string) {
		setStatus({ status: "queued" });
		setJobId(id);
	}

	function fail(message: string) {
		setJobId(null);
		setStatus({ status: "failed", errors: [message] });
	}

	return { status, importing, start, fail };
}

function JobStatusFeedback({ status }: { status: JobStatus | null }) {
	if (!status) {
		return null;
	}
	const errorCount = status.errors?.length ?? 0;
	return (
		<div
			className={`rounded-md border p-2 text-xs ${jobStatusClass(status.status)}`}
		>
			{status.status === "queued" && "Queued. Processing in the background."}
			{status.status === "running" &&
				`Running… ${status.extractedCount ?? 0} imported`}
			{status.status === "done" && (
				<span>
					Done. {status.extractedCount ?? 0} imported
					{errorCount > 0 && (
						<span className="text-destructive">
							{" "}
							· {errorCount} error{errorCount === 1 ? "" : "s"}
						</span>
					)}
				</span>
			)}
			{status.status === "failed" &&
				`Failed. ${(status.errors ?? []).join(", ")}`}
		</div>
	);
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

// ─── PurgeSection ─────────────────────────────────────────────────────────────

const PURGE_KINDS = [
	"github",
	"discord",
	"telegram",
	"text-paste",
	"component-library",
] as const;

function PurgeSection() {
	const [purging, setPurging] = useState<string | null>(null);
	const { confirm, dialog: confirmDialog } = useConfirm();

	async function purge(kind: string, processed: string, label: string) {
		const confirmed = await confirm({
			title: `Purge ${label}?`,
			description:
				"These raw sources are deleted permanently. Purged URLs can be scraped again.",
			actionLabel: "Purge",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setPurging(`${kind}-${processed}`);
		try {
			const result = await purgeRawSources(kind, processed);
			toast.success(`Purged ${result.deleted} sources`);
		} catch {
			toast.error("Purge failed");
		} finally {
			setPurging(null);
		}
	}

	return (
		<section>
			{confirmDialog}
			<h2 className="mb-4 font-medium text-foreground text-sm">Raw sources</h2>
			<p className="mb-3 text-muted-foreground text-xs">
				Dedup table: processed URLs are not scraped again. Use these buttons to
				purge entries.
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

const TextPasteSection = memo(function TextPasteSection() {
	const [text, setText] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [jobId, setJobId] = useState<string | null>(null);
	const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);

	const detectedUrls = [...new Set(text.match(URL_DETECT_RE) ?? [])];

	useEffect(() => {
		if (!jobId) {
			return;
		}
		const id = setInterval(async () => {
			try {
				const s = await getJobStatus(jobId);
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
			toast.error(err instanceof Error ? err.message : "Submit failed");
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
					placeholder="Paste any text containing URLs. Each URL is extracted and queued."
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
						className={`rounded-md border p-3 text-xs ${jobStatusClass(jobStatus.status)}`}
					>
						{jobStatus.status === "queued" &&
							"Queued. Processing in the background."}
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

const ComponentLibraryImportSection = memo(
	function ComponentLibraryImportSection() {
		const [name, setName] = useState("");
		const [componentsUrl, setComponentsUrl] = useState("");
		const [homepageUrl, setHomepageUrl] = useState("");
		const [repoUrl, setRepoUrl] = useState("");
		const [submitting, setSubmitting] = useState(false);
		const job = useImportJob();

		async function handleSubmit(event: FormEvent) {
			event.preventDefault();
			if (!(name.trim() && componentsUrl.trim())) {
				return;
			}
			setSubmitting(true);
			try {
				const result = await importComponentLibrary({
					name: name.trim(),
					componentsUrl: componentsUrl.trim(),
					...(homepageUrl.trim() ? { homepageUrl: homepageUrl.trim() } : {}),
					...(repoUrl.trim() ? { repoUrl: repoUrl.trim() } : {}),
				});
				job.start(result.jobId);
			} catch (error) {
				job.fail(error instanceof Error ? error.message : "Import failed");
			} finally {
				setSubmitting(false);
			}
		}

		return (
			<section>
				<h2 className="mb-2 font-medium text-foreground text-sm">
					Component library
				</h2>
				<p className="mb-4 max-w-2xl text-muted-foreground text-xs">
					Paste a library name and public HTTPS component index URL. We discover
					direct component links on the same site, create draft child entries,
					and attach registered live demos or component-specific safe image and
					video previews. Pages without a preview stay draft until you add one
					in Admin → Entries.
				</p>
				<form className="max-w-2xl space-y-3" onSubmit={handleSubmit}>
					<label
						className="block space-y-1.5 text-muted-foreground text-xs"
						htmlFor="component-library-name"
					>
						<span>Library name</span>
						<Input
							id="component-library-name"
							maxLength={120}
							onChange={(event) => setName(event.target.value)}
							placeholder="shadcn/ui"
							required
							value={name}
						/>
					</label>
					<label
						className="block space-y-1.5 text-muted-foreground text-xs"
						htmlFor="component-library-index-url"
					>
						<span>Component index URL</span>
						<Input
							id="component-library-index-url"
							maxLength={2048}
							onChange={(event) => setComponentsUrl(event.target.value)}
							placeholder="https://ui.shadcn.com/docs/components"
							required
							type="url"
							value={componentsUrl}
						/>
					</label>
					<div className="grid gap-3 sm:grid-cols-2">
						<label
							className="block space-y-1.5 text-muted-foreground text-xs"
							htmlFor="component-library-homepage-url"
						>
							<span>Library homepage (optional)</span>
							<Input
								id="component-library-homepage-url"
								onChange={(event) => setHomepageUrl(event.target.value)}
								placeholder="https://ui.shadcn.com"
								type="url"
								value={homepageUrl}
							/>
						</label>
						<label
							className="block space-y-1.5 text-muted-foreground text-xs"
							htmlFor="component-library-repo-url"
						>
							<span>Repository (optional)</span>
							<Input
								id="component-library-repo-url"
								onChange={(event) => setRepoUrl(event.target.value)}
								placeholder="https://github.com/shadcn-ui/ui"
								type="url"
								value={repoUrl}
							/>
						</label>
					</div>
					<div className="flex items-center gap-3">
						<Button
							disabled={
								submitting ||
								job.importing ||
								!name.trim() ||
								!componentsUrl.trim()
							}
							size="sm"
							type="submit"
						>
							{submitting || job.importing ? "Importing…" : "Import library"}
						</Button>
						{job.status && <JobStatusFeedback status={job.status} />}
					</div>
				</form>
			</section>
		);
	}
);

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
			toast.error(err instanceof Error ? err.message : "Backfill failed");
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

interface SourceCardProps {
	count: number;
	description: string;
	importing: boolean;
	jobStatus: JobStatus | null;
	kind: string;
	onCountChange: (n: number) => void;
	onImport: () => Promise<void>;
	onScrapeAll: () => void;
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
	jobStatus,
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
				<JobStatusFeedback status={jobStatus} />
			</CardFooter>
		</Card>
	);
}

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
