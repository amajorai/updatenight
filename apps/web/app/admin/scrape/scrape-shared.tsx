"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { useEffect, useState } from "react";
import { getJobStatus } from "./actions";

export const IMPORT_PRESETS = [1, 10, 50, 100, 200] as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function jobStatusVariant(status: string) {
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

export function jobStatusClass(
	status: "queued" | "running" | "done" | "failed"
) {
	if (status === "failed") {
		return "border-destructive/30 bg-destructive/10 text-destructive";
	}
	if (status === "done") {
		return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
	}
	return "border-border bg-muted text-muted-foreground";
}

export interface JobStatus {
	errors?: string[];
	extractedCount?: number;
	status: "queued" | "running" | "done" | "failed";
}

// Tracks a background scrape job, polling its status until it finishes.
export function useImportJob() {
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

export function JobStatusFeedback({ status }: { status: JobStatus | null }) {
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

export function ImportCountSelect({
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

export interface SourceCardProps {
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

export function SourceCard({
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
