import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAdminEntries } from "./actions";
import { EntriesClient } from "./entries-client";

export const metadata: Metadata = {
	title: "Admin - Entries",
};

export default async function AdminEntriesPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const entries = await fetchAdminEntries();

	return <EntriesClient initialItems={entries} />;
}
