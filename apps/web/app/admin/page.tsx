import {
	type AdminDashboardData,
	type AdminDashboardPipeline,
	AdminDashboardView,
} from "@updatenight/ui/components/admin/dashboard/admin-dashboard-view";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import { AdminGate } from "./two-step-gate";
import { isAdminViewer } from "./viewer";

export const metadata: Metadata = {
	title: "Admin Dashboard",
};

async function fetchDashboard(): Promise<AdminDashboardData> {
	const [status, brands] = await Promise.all([
		serverFetch<{
			pipeline?: AdminDashboardPipeline;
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
		pipeline: status.pipeline,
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

export default async function AdminDashboard() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	return <AdminDashboardView data={await fetchDashboard()} />;
}
