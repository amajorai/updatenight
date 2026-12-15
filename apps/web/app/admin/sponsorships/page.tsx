import { SponsorshipsView } from "@updatenight/ui/components/admin/sponsorships/sponsorships-view";
import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import {
	bulkApproveSponsorshipsAction,
	bulkCancelSponsorshipsAction,
	fetchAdminSponsorshipsAction,
} from "./actions";

export const metadata: Metadata = { title: "Admin - Sponsorships" };

export default async function AdminSponsorshipsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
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
