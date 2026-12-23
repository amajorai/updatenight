import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchAdminCampaignsAction } from "../../campaigns/actions";
import { AdminGate } from "../../two-step-gate";
import { isAdminViewer } from "../../viewer";
import { fetchAdminDealAction } from "../actions";
import { DealEditClient } from "./deal-edit-client";

export const metadata: Metadata = {
	title: "Admin - Edit deal",
};

const OBJECT_ID = /^[a-f0-9]{24}$/i;

export default async function AdminDealEditPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const { id } = await params;
	if (!OBJECT_ID.test(id)) {
		notFound();
	}
	const [deal, campaigns] = await Promise.all([
		fetchAdminDealAction(id),
		fetchAdminCampaignsAction(),
	]);
	if (!deal) {
		notFound();
	}
	const campaign = campaigns.find((row) => row._id === deal.campaignId);

	return (
		<DealEditClient
			campaign={campaign ?? null}
			initialDeal={deal}
			key={deal._id}
		/>
	);
}
