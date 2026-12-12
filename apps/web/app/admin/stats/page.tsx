import {
	ADMIN_STATS_RANGES,
	type AdminStatsData,
	AdminStatsView,
} from "@updatenight/ui/components/admin/stats/admin-stats-view";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Admin - Stats",
};

function rangeOf(value: string | string[] | undefined): number {
	const days = Number(Array.isArray(value) ? value[0] : value);
	return ADMIN_STATS_RANGES.find((range) => range === days) ?? 7;
}

export default async function AdminStatsPage({
	searchParams,
}: {
	searchParams: Promise<{ days?: string | string[] }>;
}) {
	const days = rangeOf((await searchParams).days);
	const data = await serverFetch<AdminStatsData>(
		`/api/admin/stats?days=${days}`
	);
	return <AdminStatsView data={data} />;
}
