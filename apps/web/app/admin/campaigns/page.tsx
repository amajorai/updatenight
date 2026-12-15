import type { Metadata } from "next";
import { countDealsByCampaign } from "@/src/lib/deals-admin";
import { fetchAdminDealsAction } from "../deals/actions";
import { isAdminViewer } from "../viewer";
import { fetchAdminCampaignsAction } from "./actions";
import { AdminCampaignsClient } from "./campaigns-client";

export const metadata: Metadata = {
	title: "Admin - Deal campaigns",
};

export default async function AdminCampaignsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const [campaigns, deals] = await Promise.all([
		fetchAdminCampaignsAction(),
		fetchAdminDealsAction(),
	]);
	const dealCounts = Object.fromEntries(countDealsByCampaign(deals));

	return (
		<AdminCampaignsClient
			initialCampaigns={campaigns}
			initialDealCounts={dealCounts}
		/>
	);
}
