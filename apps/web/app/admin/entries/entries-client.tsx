"use client";

import { CATALOG_ENTRY_KINDS } from "@updatenight/types";
import {
	type EntriesApi,
	EntriesView,
} from "@updatenight/ui/components/admin/entries/entries-view";
import type { ComponentProps } from "react";
import { guardActions } from "@/src/lib/two-step/confirm";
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

const api = guardActions<EntriesApi>({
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
});

export function EntriesClient(
	props: Omit<ComponentProps<typeof EntriesView>, "api">
) {
	return <EntriesView api={api} {...props} />;
}
