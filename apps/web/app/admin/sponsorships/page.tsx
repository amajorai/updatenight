import { SponsorshipsView } from "@updatenight/ui/components/admin/sponsorships/sponsorships-view";
import type { Metadata } from "next";
import {
	bulkApproveSponsorshipsAction,
	bulkCancelSponsorshipsAction,
	fetchAdminSponsorshipsAction,
} from "./actions";

export const metadata: Metadata = { title: "Admin - Sponsorships" };

export default async function AdminSponsorshipsPage() {
	const items = await fetchAdminSponsorshipsAction();
	return (
		<SponsorshipsView
			api={{
				bulkApprove: bulkApproveSponsorshipsAction,
				bulkCancel: bulkCancelSponsorshipsAction,
				fetchAll: fetchAdminSponsorshipsAction,
			}}
			items={items}
		/>
	);
}
