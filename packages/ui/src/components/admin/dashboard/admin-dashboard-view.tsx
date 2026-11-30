"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";

export interface AdminDashboardJob {
	createdAt: string;
	errors: number;
	extractedCount: number;
	id: string;
	sourceKind: string;
	status: string;
}

/** The counts the admin overview shows; each app loads them its own way. */
export interface AdminDashboardData {
	brandCount: number;
	candidates: Record<string, number>;
	entries: Record<string, number>;
	news: Record<string, number>;
	rawSources: { processed: number; unprocessed: number };
	recentJobs: AdminDashboardJob[];
}

function sum(counts: Record<string, number>) {
	return Object.values(counts).reduce((a, b) => a + b, 0);
}

const JOB_STATUS_DOT: Record<string, string> = {
	completed: "bg-emerald-400",
	failed: "bg-red-400",
	running: "bg-blue-400",
};

function StatCard({
	href,
	label,
	sub,
	value,
}: {
	href?: string;
	label: string;
	sub?: string;
	value: number;
}) {
	const { Link } = useAdminKit();
	const card = (
		<Card className="transition-colors hover:bg-muted/50">
			<CardHeader className="pb-1">
				<CardTitle className="font-medium text-muted-foreground text-xs">
					{label}
				</CardTitle>
			</CardHeader>
			<CardContent>
				<span className="font-semibold text-2xl tabular-nums">{value}</span>
				{sub && <p className="mt-0.5 text-muted-foreground text-xs">{sub}</p>}
			</CardContent>
		</Card>
	);
	if (!href) {
		return card;
	}
	return (
		<Link className="block" href={href}>
			{card}
		</Link>
	);
}

function StatSection({
	children,
	title,
}: {
	children: ReactNode;
	title: string;
}) {
	return (
		<section className="space-y-3">
			<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
				{title}
			</h2>
			{children}
		</section>
	);
}

function StatusCounts({
	counts,
	href,
}: {
	counts: Record<string, number>;
	href: string;
}) {
	return (
		<div className="grid grid-cols-2 gap-3">
			<StatCard href={href} label="Total" value={sum(counts)} />
			<StatCard href={href} label="Published" value={counts.published ?? 0} />
			<StatCard href={href} label="Draft" value={counts.draft ?? 0} />
			<StatCard href={href} label="Archived" value={counts.archived ?? 0} />
		</div>
	);
}

function RecentJobs({ jobs }: { jobs: AdminDashboardJob[] }) {
	return (
		<Card>
			<CardContent className="p-0">
				{jobs.map((job, i) => (
					<div
						className={cn(
							"flex items-center gap-3 px-4 py-2.5",
							i > 0 && "border-border/50 border-t"
						)}
						key={job.id}
					>
						<span
							className={cn(
								"inline-block h-1.5 w-1.5 rounded-full",
								JOB_STATUS_DOT[job.status] ?? "bg-muted-foreground/30"
							)}
						/>
						<span className="font-mono text-muted-foreground text-xs">
							{job.sourceKind}
						</span>
						<span className="text-muted-foreground text-xs">
							{job.extractedCount} extracted
							{job.errors > 0 && (
								<span className="ml-1 text-red-400">· {job.errors} err</span>
							)}
						</span>
						<span className="ml-auto text-muted-foreground/60 text-xs tabular-nums">
							{new Date(job.createdAt).toLocaleString()}
						</span>
					</div>
				))}
			</CardContent>
		</Card>
	);
}

export function AdminDashboardView({ data }: { data: AdminDashboardData }) {
	const { PageHeader } = useAdminKit();
	const { brandCount, candidates, entries, news, rawSources, recentJobs } =
		data;

	return (
		<div className="space-y-8">
			<PageHeader subtitle="Platform snapshot" title="Overview" />

			<StatSection title="Entries">
				<StatusCounts counts={entries} href="/admin/entries" />
			</StatSection>

			<StatSection title="News">
				<StatusCounts counts={news} href="/admin/news" />
			</StatSection>

			<StatSection title="Brands">
				<div className="grid grid-cols-2 gap-3">
					<StatCard
						href="/admin/brands"
						label="Total brands"
						value={brandCount}
					/>
				</div>
			</StatSection>

			<StatSection title="Scrape pipeline">
				<div className="grid grid-cols-2 gap-3">
					<StatCard
						href="/admin/scrape"
						label="Pending candidates"
						sub={`${candidates.approved ?? 0} approved · ${candidates.rejected ?? 0} rejected`}
						value={candidates.pending ?? 0}
					/>
					<StatCard
						label="Raw sources"
						sub={`${rawSources.unprocessed} unprocessed`}
						value={rawSources.processed + rawSources.unprocessed}
					/>
				</div>
			</StatSection>

			{recentJobs.length > 0 && (
				<StatSection title="Recent scrape jobs">
					<RecentJobs jobs={recentJobs} />
				</StatSection>
			)}
		</div>
	);
}
