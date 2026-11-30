"use client";

import type { CatalogEntryKind } from "@updatenight/types";
import { AdminFormDialog } from "@updatenight/ui/components/admin/admin-form-dialog";
import { EntryForm } from "@updatenight/ui/components/admin/entries/entry-form";
import {
	EMPTY_ENTRY_FORM,
	type EntryInput,
	type EntryRow,
	entryToFormValues,
} from "@updatenight/ui/lib/admin/entries";

const ENTRY_DIALOG_CLASS = "max-h-[90vh] overflow-y-auto sm:max-w-2xl";

interface EntryDialogProps {
	error: string | null;
	kinds: readonly CatalogEntryKind[];
	libraries: EntryRow[];
	onClose: () => void;
	onSubmit: (values: EntryInput) => Promise<void>;
	saving: boolean;
}

export function CreateEntryDialog({
	open,
	...form
}: EntryDialogProps & { open: boolean }) {
	return (
		<AdminFormDialog
			className={ENTRY_DIALOG_CLASS}
			onClose={form.onClose}
			open={open}
			title="New entry"
		>
			<EntryForm
				error={form.error}
				initial={EMPTY_ENTRY_FORM}
				key={String(open)}
				kinds={form.kinds}
				libraries={form.libraries}
				onCancel={form.onClose}
				onSubmit={form.onSubmit}
				saving={form.saving}
				submitLabel="Create entry"
			/>
		</AdminFormDialog>
	);
}

export function EditEntryDialog({
	entry,
	...form
}: EntryDialogProps & { entry: EntryRow | null }) {
	return (
		<AdminFormDialog
			className={ENTRY_DIALOG_CLASS}
			onClose={form.onClose}
			open={entry !== null}
			title={`Edit entry: ${entry?.name ?? ""}`}
		>
			{entry && (
				<EntryForm
					error={form.error}
					initial={entryToFormValues(entry)}
					key={entry._id}
					kinds={form.kinds}
					libraries={form.libraries}
					onCancel={form.onClose}
					onSubmit={form.onSubmit}
					saving={form.saving}
					submitLabel="Save changes"
				/>
			)}
		</AdminFormDialog>
	);
}
