import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import { fetchAdminEntries } from "./actions";
import { EntriesClient } from "./entries-client";

export const metadata: Metadata = {
	title: "Admin - Entries",
};

export default async function AdminEntriesPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const entries = await fetchAdminEntries();

	return <EntriesClient initialItems={entries} />;
}
