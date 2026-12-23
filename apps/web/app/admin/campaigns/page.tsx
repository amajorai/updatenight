import type { Metadata } from "next";
import { countDealsByCampaign } from "@/src/lib/deals-admin";
import { fetchAdminDealsAction } from "../deals/actions";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAdminCampaignsAction } from "./actions";
import { AdminCampaignsClient } from "./campaigns-client";

export const metadata: Metadata = {
	title: "Admin - Deal campaigns",
};

export default async function AdminCampaignsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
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
