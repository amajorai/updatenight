import { toast } from "sonner";
import type { EntryRow } from "./actions";
import {
	archiveEntryAction,
	bulkArchiveEntriesAction,
	bulkHardDeleteEntriesAction,
	bulkProcessEntriesAction,
	bulkPublishEntriesAction,
	processEntryAction,
	publishEntryAction,
} from "./actions";

// Optimistic single-row and bulk status mutations for the entries grid
export function createEntryMutations(
	patchCache: (updater: (prev: EntryRow[]) => EntryRow[]) => void,
	invalidate: () => void
) {
	async function handlePublish(id: string) {
		patchCache((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "published" } : r))
		);
		try {
			const result = await publishEntryAction(id);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Publish failed");
				return;
			}
			toast.success("Published");
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		}
	}

	async function handleArchive(id: string) {
		patchCache((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "archived" } : r))
		);
		try {
			const result = await archiveEntryAction(id);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Archive failed");
				return;
			}
			toast.success("Archived");
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		}
	}

	async function handleProcess(id: string) {
		patchCache((prev) =>
			prev.map((r) =>
				r._id === id ? { ...r, aiProcessed: "processing" as const } : r
			)
		);
		try {
			const result = await processEntryAction(id);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Process failed");
				return;
			}
			toast.success("Processing…");
			setTimeout(() => invalidate(), 55_000);
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		}
	}

	async function doBulkPublish(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) => (ids.includes(r._id) ? { ...r, status: "published" } : r))
		);
		const r = await bulkPublishEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			toast.error(r.error ?? "Failed");
			return;
		}
		toast.success(`Published ${ids.length}`);
	}

	async function doBulkArchive(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) => (ids.includes(r._id) ? { ...r, status: "archived" } : r))
		);
		const r = await bulkArchiveEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			toast.error(r.error ?? "Failed");
			return;
		}
		toast.success(`Archived ${ids.length}`);
	}

	async function doBulkProcess(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) =>
				ids.includes(r._id) ? { ...r, aiProcessed: "processing" as const } : r
			)
		);
		const r = await bulkProcessEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			toast.error(r.error ?? "Failed");
			return;
		}
		toast.success(`Processing ${ids.length}…`);
		setTimeout(() => invalidate(), 55_000);
	}

	async function doBulkDelete(ids: string[]) {
		patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
		const r = await bulkHardDeleteEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			toast.error(r.error ?? "Failed");
			return;
		}
		toast.success(`Deleted ${ids.length}`);
	}

	return {
		handlePublish,
		handleArchive,
		handleProcess,
		doBulkPublish,
		doBulkArchive,
		doBulkProcess,
		doBulkDelete,
	};
}
