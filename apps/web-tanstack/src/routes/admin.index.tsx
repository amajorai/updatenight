import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";

const fetchDashboard = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(async () => {
	const { connectMongo, Entry, News, Candidate, RawSource, ScrapeJob, Brand } =
		await import("@updatenight/db");
	await connectMongo();

	const [entryStats, newsStats, candidateStats, rawSourceStats, recentJobs, brandCount] =
		await Promise.all([
			Entry.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			News.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			Candidate.aggregate([
				{ $group: { _id: "$status", count: { $sum: 1 } } },
			]),
			RawSource.aggregate([
				{ $group: { _id: "$processed", count: { $sum: 1 } } },
			]),
			ScrapeJob.find({}).sort({ createdAt: -1 }).limit(8).lean(),
			Brand.countDocuments(),
		]);

	const toMap = (arr: { _id: string; count: number }[]) =>
		Object.fromEntries(arr.map((r) => [r._id, r.count]));

	return {
		entries: toMap(entryStats),
		news: toMap(newsStats),
		candidates: toMap(candidateStats),
		rawSources: {
			processed: rawSourceStats.find((r) => r._id === true)?.count ?? 0,
			unprocessed: rawSourceStats.find((r) => r._id === false)?.count ?? 0,
		},
		brandCount,
		recentJobs: recentJobs.map((j) => ({
			id: j._id.toString(),
			status: j.status as string,
			sourceKind: (j.sourceKind as string) ?? "unknown",
			extractedCount: (j.extractedCount as number) ?? 0,
			errors: ((j.errors as unknown[]) ?? []).length,
			createdAt: (j.createdAt as Date).toISOString(),
		})),
	};
});

export const Route = createFileRoute("/admin/")({
	loader: () => fetchDashboard(),
	component: AdminDashboard,
});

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
				{sub && (
					<p className="mt-0.5 text-muted-foreground text-xs">{sub}</p>
				)}
			</CardContent>
		</Card>
	);

	if (href) {
		return (
			<Link className="block" to={href as "/admin"}>
				{card}
			</Link>
		);
	}
	return card;
}

function statusDot(status: string) {
	if (status === "completed")
		return "inline-block h-1.5 w-1.5 rounded-full bg-emerald-400";
	if (status === "failed")
		return "inline-block h-1.5 w-1.5 rounded-full bg-red-400";
	if (status === "running")
		return "inline-block h-1.5 w-1.5 rounded-full bg-blue-400";
	return "inline-block h-1.5 w-1.5 rounded-full bg-muted-foreground/30";
}

function AdminDashboard() {
	const { entries, news, candidates, rawSources, brandCount, recentJobs } =
		Route.useLoaderData();

	const totalEntries = sum(entries);
	const totalNews = sum(news);
	const pendingCandidates = candidates.pending ?? 0;

	return (
		<div className="space-y-8">
			<div>
				<h1 className="font-semibold text-xl">Overview</h1>
				<p className="mt-0.5 text-muted-foreground text-sm">
					Platform snapshot
				</p>
			</div>

			<section className="space-y-3">
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
					Entries
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<StatCard href="/admin/entries" label="Total" value={totalEntries} />
					<StatCard href="/admin/entries" label="Published" value={entries.published ?? 0} />
					<StatCard href="/admin/entries" label="Draft" value={entries.draft ?? 0} />
					<StatCard href="/admin/entries" label="Archived" value={entries.archived ?? 0} />
				</div>
			</section>

			<section className="space-y-3">
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
					News
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<StatCard href="/admin/news" label="Total" value={totalNews} />
					<StatCard href="/admin/news" label="Published" value={news.published ?? 0} />
					<StatCard href="/admin/news" label="Draft" value={news.draft ?? 0} />
					<StatCard href="/admin/news" label="Archived" value={news.archived ?? 0} />
				</div>
			</section>

			<section className="space-y-3">
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
					Brands
				</h2>
				<div className="grid grid-cols-2 gap-3">
					<StatCard href="/admin/brands" label="Total brands" value={brandCount} />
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
						value={pendingCandidates}
						sub={`${candidates.approved ?? 0} approved · ${candidates.rejected ?? 0} rejected`}
					/>
					<StatCard
						label="Raw sources"
						value={rawSources.processed + rawSources.unprocessed}
						sub={`${rawSources.unprocessed} unprocessed`}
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
									className={`flex items-center gap-3 px-4 py-2.5${i !== 0 ? " border-t border-border/50" : ""}`}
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
