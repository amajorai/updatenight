"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { PresetSelect } from "@updatenight/ui/components/admin/scrape/scrape-shared";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useImportJob } from "@updatenight/ui/hooks/admin/use-import-job";
import {
	countLabel,
	errorMessage,
} from "@updatenight/ui/lib/admin/action-result";
import {
	BACKFILL_PRESETS,
	type BackfillResult,
	type BackfillStats,
	detectUrls,
	jobStatusClass,
	PURGE_KINDS,
	pastedLinksLabel,
	type ScrapeApi,
} from "@updatenight/ui/lib/admin/scrape";
import { cn } from "@updatenight/ui/lib/utils";
import { type FormEvent, memo, useEffect, useState } from "react";

export function PurgeSection({ purge }: { purge: ScrapeApi["purge"] }) {
	const { notify } = useAdminKit();
	const [purging, setPurging] = useState<string | null>(null);
	const { confirm, dialog: confirmDialog } = useConfirm();

	async function run(kind: string, processed: string, label: string) {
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
			const result = await purge(kind, processed);
			notify.success(`Purged ${result.deleted} sources`);
		} catch (error) {
			notify.error(errorMessage(error, "Purge failed"));
		} finally {
			setPurging(null);
		}
	}

	return (
		<section>
			{confirmDialog}
			<h2 className="mb-4 font-medium text-foreground text-lg tracking-[-0.01em]">
				Raw sources
			</h2>
			<p className="mb-3 text-muted-foreground text-xs">
				Dedup table: processed URLs are not scraped again. Use these buttons to
				purge entries.
			</p>
			<div className="flex flex-wrap gap-2">
				{PURGE_KINDS.map((kind) => (
					<Button
						disabled={purging !== null}
						key={kind}
						onClick={() => run(kind, "true", `processed ${kind} sources`)}
						size="sm"
						variant="destructive"
					>
						{purging === `${kind}-true`
							? "Purging…"
							: `Purge processed ${kind}`}
					</Button>
				))}
				<Button
					disabled={purging !== null}
					onClick={() => run("all", "all", "ALL raw sources")}
					size="sm"
					variant="destructive"
				>
					{purging === "all-all" ? "Purging…" : "Purge all"}
				</Button>
			</div>
		</section>
	);
}

export const TextPasteSection = memo(function TextPasteSection({
	poll,
	submitText,
}: {
	poll: ScrapeApi["jobStatus"];
	submitText: ScrapeApi["submitText"];
}) {
	const { notify } = useAdminKit();
	const [text, setText] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [linksLabel, setLinksLabel] = useState("");
	const job = useImportJob(poll);
	const detectedUrls = detectUrls(text);
	const urlCount = countLabel(detectedUrls.length, "URL");

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		if (!text.trim()) {
			return;
		}
		setSubmitting(true);
		job.clear();
		setLinksLabel("");
		try {
			const started = await submitText(text);
			job.start(started);
			setLinksLabel(pastedLinksLabel(started));
			setText("");
		} catch (err) {
			notify.error(errorMessage(err, "Submit failed"));
		} finally {
			setSubmitting(false);
		}
	}

	const status = job.status;
	return (
		<section>
			<h2 className="mb-4 font-medium text-foreground text-lg tracking-[-0.01em]">
				Text paste
			</h2>
			<form className="space-y-3" onSubmit={handleSubmit}>
				<Textarea
					className="resize-y text-sm"
					onChange={(e) => setText(e.target.value)}
					placeholder="Paste any text containing URLs. Each URL is extracted and queued."
					rows={6}
					value={text}
				/>
				{detectedUrls.length > 0 && (
					<p className="text-muted-foreground text-xs">{urlCount} detected</p>
				)}
				{status && (
					<div
						className={cn(
							"rounded-xl px-4 py-3 text-sm",
							jobStatusClass(status.status)
						)}
					>
						{status.status === "queued" &&
							"Queued. Processing in the background."}
						{status.status === "running" && "Running…"}
						{status.status === "done" &&
							`Done. ${status.extractedCount ?? 0} new entries extracted.`}
						{status.status === "failed" &&
							`Failed. ${(status.errors ?? []).join(", ")}`}
					</div>
				)}
				{status && linksLabel && (
					<p className="text-muted-foreground text-xs">Links: {linksLabel}</p>
				)}
				<Button
					disabled={submitting || detectedUrls.length === 0}
					size="sm"
					type="submit"
				>
					{submitting
						? "Submitting…"
						: `Queue${detectedUrls.length > 0 ? ` ${urlCount}` : ""}`}
				</Button>
			</form>
		</section>
	);
});

export const ImageBackfillSection = memo(function ImageBackfillSection({
	backfillImages,
	backfillStats,
}: {
	backfillImages: ScrapeApi["backfillImages"];
	backfillStats: ScrapeApi["backfillStats"];
}) {
	const { notify } = useAdminKit();
	const [stats, setStats] = useState<BackfillStats | null>(null);
	const [limit, setLimit] = useState(10);
	const [running, setRunning] = useState(false);
	const [result, setResult] = useState<BackfillResult | null>(null);

	useEffect(() => {
		backfillStats()
			.then(setStats)
			.catch(() => null);
	}, [backfillStats]);

	async function run() {
		setRunning(true);
		setResult(null);
		try {
			setResult(await backfillImages(limit));
			setStats(await backfillStats());
		} catch (err) {
			notify.error(errorMessage(err, "Backfill failed"));
		} finally {
			setRunning(false);
		}
	}

	return (
		<section>
			<h2 className="mb-4 font-medium text-foreground text-lg tracking-[-0.01em]">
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
				<PresetSelect
					disabled={running}
					onChange={setLimit}
					presets={BACKFILL_PRESETS}
					value={limit}
				/>
				<Button disabled={running} onClick={run} size="sm" variant="secondary">
					{running ? "Running…" : "Backfill"}
				</Button>
			</div>
			{result && (
				<div className="mt-3 rounded-xl bg-foreground/[0.04] px-4 py-3 text-muted-foreground text-sm">
					{result.processed} checked ·{" "}
					<span className="text-emerald-800 dark:text-emerald-400">
						{result.updated} updated
					</span>
					{result.errors > 0 && (
						<span className="text-destructive"> · {result.errors} errors</span>
					)}
				</div>
			)}
		</section>
	);
});
