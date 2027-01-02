"use client";

import { StatusBadge } from "@updatenight/ui/components/badge";
import { Card, CardFooter, CardHeader } from "@updatenight/ui/components/card";
import { countLabel } from "@updatenight/ui/lib/admin/action-result";
import {
	jobStatusBadge,
	PIPELINE_ROWS,
	type ScrapeStatus,
} from "@updatenight/ui/lib/admin/scrape";
import type { ReactNode } from "react";

function StatusColumn({
	children,
	empty,
	title,
}: {
	children: ReactNode;
	empty: boolean;
	title: string;
}) {
	return (
		<div>
			<p className="mb-2 font-medium text-foreground/60 text-xs">{title}</p>
			{empty && <p className="text-muted-foreground">none</p>}
			{children}
		</div>
	);
}

function CountList({ counts }: { counts: Record<string, number> }) {
	return Object.entries(counts).map(([status, count]) => (
		<p key={status}>
			<span className="text-muted-foreground">{status}:</span> {count}
		</p>
	));
}

/** Raw source, pipeline, entry and news counts and the recent scrape jobs. */
export function ScrapeStatusCard({ status }: { status: ScrapeStatus }) {
	const { pipeline } = status;
	return (
		<Card
			className="rounded-2xl bg-foreground/[0.04] shadow-none ring-0"
			size="sm"
		>
			<CardHeader>
				<div className="grid grid-cols-2 gap-6 text-sm sm:grid-cols-4">
					<StatusColumn
						empty={Object.keys(status.rawSources).length === 0}
						title="Raw sources"
					>
						{Object.entries(status.rawSources).map(([kind, counts]) => (
							<div className="mb-1" key={kind}>
								<span className="text-foreground">{kind}</span>
								<div className="ml-2 text-muted-foreground">
									<span className="text-emerald-800 dark:text-emerald-400">
										{counts.processed} done
									</span>
									{" / "}
									<span className="text-muted-foreground">
										{counts.unprocessed} pending
									</span>
								</div>
							</div>
						))}
					</StatusColumn>
					<StatusColumn empty={!pipeline} title="Pipeline">
						{pipeline &&
							PIPELINE_ROWS.map(([key, label]) => (
								<p key={key}>
									<span className="text-muted-foreground">{label}</span>{" "}
									<span
										className={
											key === "failed" && pipeline.failed
												? "text-destructive"
												: undefined
										}
									>
										{pipeline[key] ?? 0}
									</span>
								</p>
							))}
					</StatusColumn>
					<StatusColumn
						empty={Object.keys(status.entries).length === 0}
						title="Entries"
					>
						<CountList counts={status.entries} />
					</StatusColumn>
					<StatusColumn
						empty={Object.keys(status.news).length === 0}
						title="News"
					>
						<CountList counts={status.news} />
					</StatusColumn>
				</div>
			</CardHeader>
			{status.recentJobs.length > 0 && (
				<CardFooter className="flex-col items-start gap-2">
					<p className="font-medium text-foreground/60 text-xs">Recent jobs</p>
					<div className="w-full space-y-1.5">
						{status.recentJobs.map((j) => (
							<div className="flex items-center gap-2 text-sm" key={j.id}>
								<StatusBadge
									className="capitalize"
									state={jobStatusBadge(j.status)}
								>
									{j.status}
								</StatusBadge>
								<span className="text-muted-foreground">{j.sourceKind}</span>
								<span>
									{j.extractedCount}/{j.inputSize} extracted
								</span>
								{j.errors.length > 0 && (
									<span className="text-destructive" title={j.errors[0]}>
										{countLabel(j.errors.length, "error")}
									</span>
								)}
							</div>
						))}
					</div>
				</CardFooter>
			)}
		</Card>
	);
}
