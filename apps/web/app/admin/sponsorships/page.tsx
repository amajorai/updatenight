import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAdminSponsorshipsAction } from "./actions";
import { SponsorshipsClient } from "./sponsorships-client";

export const metadata: Metadata = { title: "Admin - Sponsorships" };

export default async function AdminSponsorshipsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const items = await fetchAdminSponsorshipsAction();
	return <SponsorshipsClient items={items} />;
}
