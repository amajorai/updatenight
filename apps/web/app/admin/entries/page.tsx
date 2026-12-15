import { CATALOG_ENTRY_KINDS } from "@updatenight/types";
import { EntriesView } from "@updatenight/ui/components/admin/entries/entries-view";
import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import {
	archiveEntryAction,
	bulkArchiveEntriesAction,
	bulkHardDeleteEntriesAction,
	bulkProcessEntriesAction,
	bulkPublishEntriesAction,
	createEntryAction,
	fetchAdminEntries,
	fetchEntryUpdateRequestsAction,
	hardDeleteEntryAction,
	processEntryAction,
	publishEntryAction,
	resolveUpdateRequestAction,
	updateEntryAction,
} from "./actions";

export const metadata: Metadata = {
	title: "Admin - Entries",
};

export default async function AdminEntriesPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const entries = await fetchAdminEntries();

	return (
		<EntriesView
			api={{
				// The API queues the AI run and answers at once.
				aiProcessing: "background",
				archive: archiveEntryAction,
				bulkArchive: bulkArchiveEntriesAction,
				bulkDelete: bulkHardDeleteEntriesAction,
				bulkProcess: bulkProcessEntriesAction,
				bulkPublish: bulkPublishEntriesAction,
				create: createEntryAction,
				fetchAll: fetchAdminEntries,
				kinds: CATALOG_ENTRY_KINDS,
				process: processEntryAction,
				publish: publishEntryAction,
				remove: hardDeleteEntryAction,
				update: updateEntryAction,
				updateRequests: {
					list: fetchEntryUpdateRequestsAction,
					resolve: resolveUpdateRequestAction,
				},
			}}
			initialItems={entries}
		/>
	);
}
