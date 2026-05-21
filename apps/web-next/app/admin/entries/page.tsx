import type { Metadata } from "next";
import { fetchAdminEntries } from "./actions";
import { EntriesClient } from "./entries-client";

export const metadata: Metadata = {
	title: "Admin - Entries",
};

export default async function AdminEntriesPage() {
	const entries = await fetchAdminEntries();

	return <EntriesClient initialData={entries} />;
}
