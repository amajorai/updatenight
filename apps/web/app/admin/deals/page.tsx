import type { Metadata } from "next";
import { parseDealFilters } from "@/src/lib/deals-admin";
import { fetchAdminCampaignsAction } from "../campaigns/actions";
import { isAdminViewer } from "../viewer";
import { fetchAdminDealsAction } from "./actions";
import { AdminDealsClient } from "./deals-client";

export const metadata: Metadata = {
	title: "Admin - Deals",
};

export default async function AdminDealsPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const filters = parseDealFilters(await searchParams);
	const [campaigns, deals] = await Promise.all([
		fetchAdminCampaignsAction(),
		fetchAdminDealsAction({
			campaign: filters.campaign,
			status: filters.status,
		}),
	]);

	return (
		<AdminDealsClient
			campaigns={campaigns}
			filters={filters}
			initialDeals={deals}
			key={JSON.stringify(filters)}
		/>
	);
}
