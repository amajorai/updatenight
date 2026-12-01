"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { useImportJob } from "@updatenight/ui/hooks/admin/use-import-job";
import {
	IMPORT_PRESETS,
	type JobStatus,
	jobStatusClass,
	type ScrapeSourceApi,
} from "@updatenight/ui/lib/admin/scrape";
import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";

/** A row of small buttons to pick one of `presets`. */
export function PresetSelect({
	disabled,
	onChange,
	presets,
	value,
}: {
	disabled: boolean;
	onChange: (n: number) => void;
	presets: readonly number[];
	value: number;
}) {
	return (
		<div className="flex items-center gap-0.5">
			{presets.map((n) => (
				<Button
					className={cn(
						"min-w-[28px] rounded-sm",
						value === n
							? "bg-foreground/10 text-foreground hover:bg-foreground/10 hover:text-foreground"
							: "text-foreground/40"
					)}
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

export function JobStatusFeedback({ status }: { status: JobStatus | null }) {
	if (!status) {
		return null;
	}
	const errorCount = status.errors?.length ?? 0;
	return (
		<div
			className={cn(
				"rounded-xl px-3 py-2 text-xs",
				jobStatusClass(status.status)
			)}
		>
			{status.status === "queued" && "Queued. Processing in the background."}
			{status.status === "running" &&
				`Running… ${status.extractedCount ?? 0} imported`}
			{status.status === "done" && (
				<span>
					Done. {status.extractedCount ?? 0} imported
					{(status.skipped ?? 0) > 0 && `, ${status.skipped} skipped`}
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

/** One scrape source: pick a count and import, or scrape everything. */
export function SourceCard({
	description,
	kind,
	onScrapeAll,
	poll,
	source,
	title,
	triggering,
}: {
	description: string;
	kind: string;
	onScrapeAll: () => void;
	poll: (jobId: string) => Promise<JobStatus | null>;
	source: ScrapeSourceApi;
	title: string;
	triggering: string | null;
}) {
	const [count, setCount] = useState(1);
	const job = useImportJob(poll);
	const busy = job.importing || triggering !== null;
	return (
		<Card
			className="rounded-2xl bg-foreground/[0.04] shadow-none ring-0"
			size="sm"
		>
			<CardHeader>
				<CardTitle className="text-[16px]">{title}</CardTitle>
				<CardDescription className="text-[14px] leading-relaxed">
					{description}
				</CardDescription>
			</CardHeader>
			<CardFooter className="flex-col items-start gap-2">
				<div className="flex flex-wrap items-center gap-2">
					<PresetSelect
						disabled={busy}
						onChange={setCount}
						presets={IMPORT_PRESETS}
						value={count}
					/>
					<Button
						disabled={busy}
						onClick={() => job.run(() => source.import(count))}
						size="sm"
						variant="secondary"
					>
						{job.importing ? "Importing…" : "Import"}
					</Button>
					<Button
						disabled={triggering !== null}
						onClick={onScrapeAll}
						size="sm"
					>
						{triggering === kind ? "Running…" : "Scrape all"}
					</Button>
				</div>
				<JobStatusFeedback status={job.status} />
			</CardFooter>
		</Card>
	);
}
