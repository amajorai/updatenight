import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/src/components/page-header";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Admin Dashboard",
};

async function fetchDashboard() {
	const [status, brands] = await Promise.all([
		serverFetch<{
			rawSources: Record<string, { processed: number; unprocessed: number }>;
			candidates: Record<string, number>;
			entries: Record<string, number>;
			news: Record<string, number>;
			recentJobs: {
				_id: string;
				status: string;
				sourceKind: string;
				extractedCount: number;
				errors: string[];
				createdAt: string;
			}[];
		}>("/api/admin/scrape/status"),
		serverFetch<{ _id: string }[]>("/api/brands"),
	]);

	const rawSourceTotals = Object.values(status.rawSources).reduce(
		(acc, v) => ({
			processed: acc.processed + v.processed,
			unprocessed: acc.unprocessed + v.unprocessed,
		}),
		{ processed: 0, unprocessed: 0 }
	);

	return {
		entries: status.entries,
		news: status.news,
		candidates: status.candidates,
		rawSources: rawSourceTotals,
		brandCount: brands.length,
		// The API sends lean Mongo documents, so the job id arrives as _id.
		recentJobs: status.recentJobs.map((j) => ({
			id: String(j._id),
			status: j.status,
			sourceKind: j.sourceKind,
			extractedCount: j.extractedCount,
			errors: j.errors.length,
			createdAt: j.createdAt,
		})),
	};
}

function sum(obj: Record<string, number>) {
	return Object.values(obj).reduce((a, b) => a + b, 0);
}

function StatCard({
	label,
	value,
	sub,
	href,
}: {
	label: string;
	value: number;
	sub?: string;
	href?: string;
}) {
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

	if (href) {
		return (
			<Link className="block" href={href}>
				{card}
			</Link>
		);
	}
	return card;
}

function statusDot(status: string) {
	if (status === "completed") {
		return "inline-block h-1.5 w-1.5 rounded-full bg-emerald-400";
	}
	if (status === "failed") {
		return "inline-block h-1.5 w-1.5 rounded-full bg-red-400";
	}
	if (status === "running") {
		return "inline-block h-1.5 w-1.5 rounded-full bg-blue-400";
	}
	return "inline-block h-1.5 w-1.5 rounded-full bg-muted-foreground/30";
}

export default async function AdminDashboard() {
	const { entries, news, candidates, rawSources, brandCount, recentJobs } =
		await fetchDashboard();

	const totalEntries = sum(entries);
	const totalNews = sum(news);
	const pendingCandidates = candidates.pending ?? 0;

	return (
		<div className="space-y-8">
			<PageHeader subtitle="Platform snapshot" title="Overview" />

			<section className="space-y-3">
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
					Entries
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<StatCard href="/admin/entries" label="Total" value={totalEntries} />
					<StatCard
						href="/admin/entries"
						label="Published"
						value={entries.published ?? 0}
					/>
					<StatCard
						href="/admin/entries"
						label="Draft"
						value={entries.draft ?? 0}
					/>
					<StatCard
						href="/admin/entries"
						label="Archived"
						value={entries.archived ?? 0}
					/>
				</div>
			</section>

			<section className="space-y-3">
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
					News
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<StatCard href="/admin/news" label="Total" value={totalNews} />
					<StatCard
						href="/admin/news"
						label="Published"
						value={news.published ?? 0}
					/>
					<StatCard href="/admin/news" label="Draft" value={news.draft ?? 0} />
					<StatCard
						href="/admin/news"
						label="Archived"
						value={news.archived ?? 0}
					/>
				</div>
			</section>

			<section className="space-y-3">
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
					Brands
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<StatCard
						href="/admin/brands"
						label="Total brands"
						value={brandCount}
					/>
				</div>
			</section>

			<section className="space-y-3">
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
					Scrape pipeline
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<StatCard
						href="/admin/scrape"
						label="Pending candidates"
						sub={`${candidates.approved ?? 0} approved · ${candidates.rejected ?? 0} rejected`}
						value={pendingCandidates}
					/>
					<StatCard
						label="Raw sources"
						sub={`${rawSources.unprocessed} unprocessed`}
						value={rawSources.processed + rawSources.unprocessed}
					/>
				</div>
			</section>

			{recentJobs.length > 0 && (
				<section className="space-y-3">
					<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
						Recent scrape jobs
					</h2>
					<Card>
						<CardContent className="p-0">
							{recentJobs.map((job, i) => (
								<div
									className={`flex items-center gap-3 px-4 py-2.5${i === 0 ? "" : "border-border/50 border-t"}`}
									key={job.id}
								>
									<span className={statusDot(job.status)} />
									<span className="font-mono text-muted-foreground text-xs">
										{job.sourceKind}
									</span>
									<span className="text-muted-foreground text-xs">
										{job.extractedCount} extracted
										{job.errors > 0 && (
											<span className="ml-1 text-red-400">
												· {job.errors} err
											</span>
										)}
									</span>
									<span className="ml-auto text-muted-foreground/60 text-xs tabular-nums">
										{new Date(job.createdAt).toLocaleString()}
									</span>
								</div>
							))}
						</CardContent>
					</Card>
				</section>
			)}
		</div>
	);
}
