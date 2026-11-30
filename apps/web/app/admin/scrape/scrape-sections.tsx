"use client";

import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Input } from "@updatenight/ui/components/input";
import { Textarea } from "@updatenight/ui/components/textarea";
import { type FormEvent, memo, useEffect, useState } from "react";
import { toast } from "sonner";
import {
	fetchImageBackfillStats,
	getJobStatus,
	importComponentLibrary,
	purgeRawSources,
	runImageBackfill,
	submitTextPaste,
} from "./actions";
import {
	type JobStatus,
	JobStatusFeedback,
	jobStatusClass,
	useImportJob,
} from "./scrape-shared";

// ─── PurgeSection ─────────────────────────────────────────────────────────────

export const PURGE_KINDS = [
	"github",
	"discord",
	"telegram",
	"text-paste",
	"component-library",
] as const;

export function PurgeSection() {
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

export const URL_DETECT_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

export const TextPasteSection = memo(function TextPasteSection() {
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

export const ComponentLibraryImportSection = memo(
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

export const BACKFILL_PRESETS = [5, 10, 25, 50] as const;

export const ImageBackfillSection = memo(function ImageBackfillSection() {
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
