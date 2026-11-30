import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { Button } from "@updatenight/ui/components/button";
import { Textarea } from "@updatenight/ui/components/textarea";
import { sileo } from "sileo";
import {
	fetchImageBackfillStats,
	getTextPasteJobStatus,
	purgeRawSources,
	runImageBackfill,
	submitTextPaste,
} from "@/routes/admin.scrape";

// ─── PurgeSection ─────────────────────────────────────────────────────────────

export const PURGE_KINDS = ["github", "discord", "telegram", "text-paste"] as const;

export function PurgeSection() {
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

export const URL_DETECT_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

export type PasteJobStatus = {
	status: "queued" | "running" | "done" | "failed";
	extractedCount?: number;
	errors?: string[];
};

export const TextPasteSection = React.memo(function TextPasteSection() {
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

export const BACKFILL_PRESETS = [5, 10, 25, 50] as const;

export const ImageBackfillSection = React.memo(function ImageBackfillSection() {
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
