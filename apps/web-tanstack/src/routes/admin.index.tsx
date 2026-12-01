import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	type AdminDashboardData,
	AdminDashboardView,
} from "@updatenight/ui/components/admin/dashboard/admin-dashboard-view";

const fetchDashboard = createServerFn({ method: "GET" }).middleware([adminMiddleware]).handler(async (): Promise<AdminDashboardData> => {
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

function AdminDashboard() {
	return <AdminDashboardView data={Route.useLoaderData()} />;
}
