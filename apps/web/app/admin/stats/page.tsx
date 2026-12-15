import {
	type AdminStatsData,
	AdminStatsView,
} from "@updatenight/ui/components/admin/stats/admin-stats-view";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import { isAdminViewer } from "../viewer";

export const metadata: Metadata = {
	title: "Admin - Stats",
};

// The ranges the API takes. Kept here: a value exported by a client module
// is only a reference on the server, not the array itself.
const RANGES = [7, 30, 90];

function rangeOf(value: string | string[] | undefined): number {
	const days = Number(Array.isArray(value) ? value[0] : value);
	return RANGES.includes(days) ? days : 7;
}

export default async function AdminStatsPage({
	searchParams,
}: {
	searchParams: Promise<{ days?: string | string[] }>;
}) {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const days = rangeOf((await searchParams).days);
	const data = await serverFetch<AdminStatsData>(
		`/api/admin/stats?days=${days}`
	);
	return <AdminStatsView data={data} />;
}
