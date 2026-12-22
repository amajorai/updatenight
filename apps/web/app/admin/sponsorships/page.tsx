import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import { fetchAdminSponsorshipsAction } from "./actions";
import { SponsorshipsClient } from "./sponsorships-client";

export const metadata: Metadata = { title: "Admin - Sponsorships" };

export default async function AdminSponsorshipsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const items = await fetchAdminSponsorshipsAction();
	return <SponsorshipsClient items={items} />;
}
