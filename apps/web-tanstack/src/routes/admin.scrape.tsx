import { adminMiddleware } from "@/middleware/auth";
﻿import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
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
import { Textarea } from "@updatenight/ui/components/textarea";
import { sileo } from "sileo";

// ─── Types ───────────────────────────────────────────────────────────────────

type TriggerResult = { jobId: string; total?: number; newUrls?: number };
type BatchImportResult = { imported: number; skipped: number; errors: string[] };

const IMPORT_PRESETS = [1, 10, 50, 100, 200] as const;

// ─── Server functions ────────────────────────────────────────────────────────

const fetchScrapeStatus = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, Entry, News, RawSource, ScrapeJob } =
		await import("@updatenight/db");
	await connectMongo();

	const [rawSourceStats, entryStats, newsStats, recentJobs] =
		await Promise.all([
			RawSource.aggregate([
				{
					$group: {
						_id: { kind: "$kind", processed: "$processed" },
						count: { $sum: 1 },
					},
				},
			]),
			Entry.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			News.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			(ScrapeJob.find({}).sort({ createdAt: -1 }).limit(8).lean() as Promise<any[]>),
		]);

	const byKind: Record<string, { processed: number; unprocessed: number }> = {};
	for (const row of rawSourceStats) {
		const kind = row._id.kind as string;
		if (!byKind[kind]) byKind[kind] = { processed: 0, unprocessed: 0 };
		if (row._id.processed) byKind[kind].processed += row.count;
		else byKind[kind].unprocessed += row.count;
	}

	return {
		rawSources: byKind,
		entries: Object.fromEntries(
			entryStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		news: Object.fromEntries(
			newsStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		) as Record<string, number>,
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		recentJobs: recentJobs.map((j: any) => ({
			id: j._id.toString(),
			sourceKind: j.sourceKind,
			status: j.status,
			inputSize: j.inputSize,
			extractedCount: j.extractedCount,
			errors: j.errors ?? [],
			createdAt: j.createdAt?.toISOString(),
		})),
	};
});

const importGithubStars = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { count: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource, ScrapeJob, Entry } = await import("@updatenight/db");
		const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
		await connectMongo();

		const fetchSize = Math.max(data.count * 3, 100);
		const stars = await discoverGitHubStars(fetchSize);

		let imported = 0;
		let skipped = 0;
		const errors: string[] = [];
		let lastEntry: { name: string; homepageUrl: string } | null = null;
		let lastUrl = "";

		for (const star of stars) {
			if (imported >= data.count) break;
			const alreadyProcessed = await RawSource.findOne({ kind: "github", url: star.url, processed: true }).lean();
			if (alreadyProcessed) { skipped++; continue; }
			const alreadyEntry = await Entry.findOne({ $or: [{ repoUrl: star.url }, { homepageUrl: star.url }] }).lean();
			if (alreadyEntry) { skipped++; continue; }

			const job = await ScrapeJob.create({ status: "queued", sourceKind: "github", inputSize: 1, extractedCount: 0, errors: [] });
			const jobId = job._id.toString();
			await RawSource.findOneAndUpdate(
				{ kind: "github", url: star.url },
				{ $set: { ref: jobId, processed: false }, $setOnInsert: { kind: "github", url: star.url, rawText: star.rawText } },
				{ upsert: true }
			);
			await runJob(jobId);
			const updatedJob = await ScrapeJob.findById(jobId).lean() as { errors?: string[] } | null;
			if (updatedJob?.errors?.length) errors.push(...updatedJob.errors);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
			const entry = await Entry.findOne({ $or: [{ repoUrl: star.url }, { homepageUrl: star.url }] }).lean() as any;
			if (entry) lastEntry = { name: entry.name, homepageUrl: entry.homepageUrl };
			lastUrl = star.url;
			imported++;
		}

		return { imported, skipped, errors, lastUrl, lastEntry };
	});

const triggerGithubScrape = createServerFn({ method: "POST" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, RawSource, ScrapeJob } = await import("@updatenight/db");
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	await connectMongo();

	const candidates = await discoverGitHubStars();
	const job = await ScrapeJob.create({ status: "queued", sourceKind: "github", inputSize: candidates.length, extractedCount: 0, errors: [] });
	const jobId = job._id.toString();

	let created = 0;
	for (const c of candidates) {
		const r = await RawSource.findOneAndUpdate(
			{ kind: "github", url: c.url },
			{ $setOnInsert: { kind: "github", ref: jobId, url: c.url, rawText: c.rawText, processed: false } },
			{ upsert: true, includeResultMetadata: true }
		);
		if (r?.lastErrorObject?.updatedExisting === false) {
			created++;
		} else {
			await RawSource.updateOne({ kind: "github", url: c.url, processed: false }, { $set: { ref: jobId } });
		}
	}

	job.inputSize = candidates.length;
	await job.save();

	// biome-ignore lint/suspicious/noEmptyBlockStatements: fire-and-forget
	runJob(jobId).catch((_e) => {});

	return { jobId, total: candidates.length, newUrls: created };
});

const importDiscord = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { count: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		const { ingestAllDiscordChannels, runOneJob } = await import("@updatenight/scraper");
		await connectMongo();
		await ingestAllDiscordChannels();

		let imported = 0;
		const errors: string[] = [];
		let lastEntry: { name: string; homepageUrl: string } | null = null;
		let lastUrl = "";

		for (let i = 0; i < data.count; i++) {
			const result = await runOneJob("discord");
			if (!result.url) break;
			if (result.errors.length) errors.push(...result.errors);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const entry = await Entry.findOne({ homepageUrl: result.url }).lean() as any;
			if (entry) lastEntry = { name: entry.name as string, homepageUrl: entry.homepageUrl as string };
			lastUrl = result.url;
			imported++;
		}

		return { imported, skipped: 0, errors, lastUrl, lastEntry };
	});

const importTelegram = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { count: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		const { ingestTelegramPosts, runOneJob } = await import("@updatenight/scraper");
		await connectMongo();
		await ingestTelegramPosts(7);

		let imported = 0;
		const errors: string[] = [];
		let lastEntry: { name: string; homepageUrl: string } | null = null;
		let lastUrl = "";

		for (let i = 0; i < data.count; i++) {
			const result = await runOneJob("telegram");
			if (!result.url) break;
			if (result.errors.length) errors.push(...result.errors);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const entry = await Entry.findOne({ homepageUrl: result.url }).lean() as any;
			if (entry) lastEntry = { name: entry.name as string, homepageUrl: entry.homepageUrl as string };
			lastUrl = result.url;
			imported++;
		}

		return { imported, skipped: 0, errors, lastUrl, lastEntry };
	});

const triggerDiscordScrape = createServerFn({ method: "POST" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestAllDiscordChannels, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestAllDiscordChannels();
	const jobId = await claimAndRun("discord");
	return { jobId };
});

const triggerTelegramScrape = createServerFn({ method: "POST" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo } = await import("@updatenight/db");
	const { ingestTelegramPosts, claimAndRun } = await import("@updatenight/scraper");
	await connectMongo();
	await ingestTelegramPosts(7);
	const jobId = await claimAndRun("telegram");
	return { jobId };
});


const fetchImageBackfillStats = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();
	const [total, missingOg, missingShot] = await Promise.all([
		Entry.countDocuments({ status: { $ne: "archived" } }),
		Entry.countDocuments({
			status: { $ne: "archived" },
			$or: [{ ogImage: { $exists: false } }, { ogImage: null }, { ogImage: "" }],
		}),
		Entry.countDocuments({
			status: { $ne: "archived" },
			"screenshots.0": { $exists: false },
		}),
	]);
	return { total, missingOg, missingShot };
});

const runImageBackfill = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { limit: number }) => data)
	.handler(async ({ data }) => {
		const { connectMongo } = await import("@updatenight/db");
		const { backfillImages } = await import("@updatenight/scraper");
		await connectMongo();
		return backfillImages(data.limit);
	});

const purgeRawSources = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { kind: string; processed: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const filter: Record<string, unknown> = {};
		if (data.kind !== "all") filter.kind = data.kind;
		if (data.processed !== "all") filter.processed = data.processed === "true";
		const result = await RawSource.deleteMany(filter);
		return { ok: true, deleted: result.deletedCount };
	});


const submitTextPaste = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { text: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, RawSource, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
		const urls = [...new Set(data.text.match(urlRegex) ?? [])];

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "text-paste",
			inputSize: urls.length,
			extractedCount: 0,
			errors: [],
		});

		let added = 0;
		for (const url of urls) {
			const result = await RawSource.findOneAndUpdate(
				{ kind: "text-paste", url },
				{ $setOnInsert: { kind: "text-paste", ref: job._id.toString(), url, processed: false } },
				{ upsert: true, includeResultMetadata: true },
			);
			if (result?.lastErrorObject?.updatedExisting === false) added++;
		}

		const jobId = job._id.toString();
		import("@updatenight/scraper")
			.then(({ runJob }) => runJob(jobId))
			// biome-ignore lint/suspicious/noEmptyBlockStatements: fire-and-forget
			.catch((_e) => {});

		return { jobId, urlCount: urls.length, newCount: added };
	});

const getTextPasteJobStatus = createServerFn({ method: "GET" }).middleware([adminMiddleware])
	.inputValidator((data: { jobId: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const job = await ScrapeJob.findById(data.jobId).lean() as any;
		if (!job) return null;
		return {
			status: job.status as "queued" | "running" | "done" | "failed",
			extractedCount: job.extractedCount as number,
			errors: job.errors as string[],
		};
	});

// ─── Route ───────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/admin/scrape")({
	component: ScrapeAdmin,
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function jobStatusVariant(status: string) {
	if (status === "done") return "secondary" as const;
	if (status === "running") return "default" as const;
	if (status === "failed") return "destructive" as const;
	return "outline" as const;
}

function ImportCountSelect({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled: boolean }) {
	return (
		<div className="flex items-center gap-0.5">
			{IMPORT_PRESETS.map((n) => (
				<Button
					key={n}
					variant="ghost"
					size="xs"
					disabled={disabled}
					onClick={() => onChange(n)}
					className={`min-w-[28px] rounded-sm ${
						value === n
							? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
							: "text-foreground/40"
					}`}
				>
					{n}
				</Button>
			))}
		</div>
	);
}

function BatchImportFeedback({ result, error }: { result: BatchImportResult | null; error: string | null }) {
	if (!result && !error) return null;
	const failed = !!error;
	return (
		<div className={`rounded-md border p-2 text-xs ${failed ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border bg-muted text-muted-foreground"}`}>
			{error && <p>{error}</p>}
			{result && (
				<span>
					{result.imported} imported
					{result.skipped > 0 && `, ${result.skipped} skipped`}
					{result.errors.length > 0 && <span className="text-destructive"> · {result.errors.length} error{result.errors.length > 1 ? "s" : ""}</span>}
				</span>
			)}
		</div>
	);
}

// ─── PurgeSection ─────────────────────────────────────────────────────────────

const PURGE_KINDS = ["github", "discord", "telegram", "text-paste"] as const;

function PurgeSection() {
	const [purging, setPurging] = React.useState<string | null>(null);

	async function purge(kind: string, processed: string, label: string) {
		if (!window.confirm(`Purge ${label}?`)) return;
		setPurging(`${kind}-${processed}`);
		try {
			const result = await purgeRawSources({ data: { kind, processed } });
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
			<p className="mb-3 text-muted-foreground text-xs">Dedup table — processed URLs won&apos;t be re-scraped. Use these buttons to purge entries.</p>
			<div className="flex flex-wrap gap-2">
				{PURGE_KINDS.map((kind) => (
					<Button
						key={kind}
						className="border-destructive/40 text-destructive hover:bg-destructive/10"
						disabled={purging !== null}
						onClick={() => purge(kind, "true", `processed ${kind} sources`)}
						size="sm"
						variant="outline"
					>
						{purging === `${kind}-true` ? "Purging…" : `Purge processed ${kind}`}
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

type PasteJobStatus = {
	status: "queued" | "running" | "done" | "failed";
	extractedCount?: number;
	errors?: string[];
};

const TextPasteSection = React.memo(function TextPasteSection() {
	const [text, setText] = React.useState("");
	const [submitting, setSubmitting] = React.useState(false);
	const [jobId, setJobId] = React.useState<string | null>(null);
	const [jobStatus, setJobStatus] = React.useState<PasteJobStatus | null>(null);

	const detectedUrls = [...new Set(text.match(URL_DETECT_RE) ?? [])];

	React.useEffect(() => {
		if (!jobId) return;
		const id = setInterval(async () => {
			try {
				const s = await getTextPasteJobStatus({ data: { jobId } });
				if (!s) return;
				setJobStatus(s);
				if (s.status === "done" || s.status === "failed") clearInterval(id);
			} catch {
				// ignore transient poll errors
			}
		}, 2000);
		return () => clearInterval(id);
	}, [jobId]);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!text.trim()) return;
		setSubmitting(true);
		setJobId(null);
		setJobStatus(null);
		try {
			const r = await submitTextPaste({ data: { text } });
			setJobId(r.jobId);
			setJobStatus({ status: "queued" });
			setText("");
		} catch (err) {
			sileo.error({ title: err instanceof Error ? err.message : "Submit failed" });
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
						{detectedUrls.length} URL{detectedUrls.length !== 1 ? "s" : ""} detected
					</p>
				)}
				{jobStatus && (
					<div className={`rounded-md border p-3 text-xs ${
						jobStatus.status === "failed"
							? "border-destructive/30 bg-destructive/10 text-destructive"
							: jobStatus.status === "done"
								? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
								: "border-border bg-muted text-muted-foreground"
					}`}>
						{jobStatus.status === "queued" && "Queued — processing in background…"}
						{jobStatus.status === "running" && "Running…"}
						{jobStatus.status === "done" && `Done. ${jobStatus.extractedCount ?? 0} new entries extracted.`}
						{jobStatus.status === "failed" && `Failed. ${(jobStatus.errors ?? []).join(", ")}`}
					</div>
				)}
				<Button disabled={submitting || detectedUrls.length === 0} size="sm" type="submit">
					{submitting
						? "Submitting…"
						: `Queue${detectedUrls.length > 0 ? ` ${detectedUrls.length} URL${detectedUrls.length !== 1 ? "s" : ""}` : ""}`}
				</Button>
			</form>
		</section>
	);
});

// ─── ImageBackfillSection ─────────────────────────────────────────────────────

const BACKFILL_PRESETS = [5, 10, 25, 50] as const;

const ImageBackfillSection = React.memo(function ImageBackfillSection() {
	const { data: stats, refetch: refetchStats } = useQuery({
		queryKey: ["admin", "image-backfill-stats"],
		queryFn: () => fetchImageBackfillStats(),
	});

	const [limit, setLimit] = React.useState(10);
	const [running, setRunning] = React.useState(false);
	const [result, setResult] = React.useState<{ processed: number; updated: number; errors: number } | null>(null);

	async function run() {
		setRunning(true);
		setResult(null);
		try {
			const r = await runImageBackfill({ data: { limit } });
			setResult(r);
			await refetchStats();
		} catch (err) {
			sileo.error({ title: err instanceof Error ? err.message : "Backfill failed" });
		} finally {
			setRunning(false);
		}
	}

	return (
		<section>
			<h2 className="mb-4 font-medium text-foreground text-sm">Image backfill</h2>
			{stats && (
				<p className="mb-3 text-muted-foreground text-xs">
					{stats.total} entries · <span className="text-muted-foreground">{stats.missingOg} missing OG</span> · <span className="text-muted-foreground">{stats.missingShot} missing screenshot</span>
				</p>
			)}
			<p className="mb-3 text-muted-foreground text-xs">
				Retries image capture for entries missing OG images or screenshots. GitHub repos fall back to social preview if site screenshot fails.
			</p>
			<div className="flex items-center gap-2">
				<div className="flex items-center gap-0.5">
					{BACKFILL_PRESETS.map((n) => (
						<Button
							key={n}
							variant="ghost"
							size="xs"
							disabled={running}
							onClick={() => setLimit(n)}
							className={`min-w-[28px] rounded-sm ${
								limit === n
									? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
									: "text-foreground/40"
							}`}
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
					{result.processed} checked · <span className="text-emerald-400">{result.updated} updated</span>
					{result.errors > 0 && <span className="text-destructive"> · {result.errors} errors</span>}
				</div>
			)}
		</section>
	);
});

// ─── ScrapeAdmin ─────────────────────────────────────────────────────────────

const SCRAPE_STATUS_KEY = ["admin", "scrape-status"] as const;

function ScrapeAdmin() {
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
